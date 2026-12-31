/* What a server on this computer consists of: worlds, backups, mods, settings and files. */
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { pack } from '../src/core/pack.js'
import { parse } from '../src/core/properties.js'
import { unzip } from '../src/core/zip.js'
import { code, level, names, save, there, until, wish } from './hosting.js'
import { pack as modpack } from './radhey-host.js'
import { once, world } from './world.js'

test('zip: written and read again, with more than 65535 files too', async () => {
    const w = await world()
    try {
        const path = join(w.home, 'a.zip'), files = [{ way: 'नमस्ते/a.txt', data: 'hello' }, ...Array.from({ length: 66000 }, (_, i) => ({ way: `f/${i}`, data: 'x' }))]
        await pack(path, files); let found = null, n = 0
        await unzip(path, name => { n++; return name === 'नमस्ते/a.txt' || name === 'f/65999' }, (name, data) => { found = { ...found, [name]: data.toString() } })
        assert.equal(n, 66001); assert.deepEqual(found, { 'नमस्ते/a.txt': 'hello', 'f/65999': 'x' })
        const stop = AbortSignal.abort(); await assert.rejects(pack(join(w.home, 'b.zip'), files, { signal: stop }), code('CANCELLED')); assert.equal(await there(join(w.home, 'b.zip.part')), false)
    } finally { await w.close() }
})

test('worlds: copied in, never changed at their old place', async () => {
    const change = { picks: {} }, w = await world(change), { hosting } = w.launcher
    try {
        const own = await w.launcher.create({ name: 'Mine', version: '26.4.1' }), from = await save(join(w.launcher.instances.game(own.id), 'saves', 'New World')); await save(join(w.home, 'official', 'saves', 'Old'), 'Old one', '1.20.1')
        const found = await hosting.saves(); assert.deepEqual(found.map(x => [x.from, x.name, x.version, x.mode]).sort(), [['Mine', 'My world', '26.4.1', 'creative'], ['Minecraft Launcher', 'Old one', '1.20.1', 'creative']]); assert.ok(!JSON.stringify(found).includes(w.home.replaceAll('\\', '\\\\')))
        const { id } = await hosting.create(await wish(w, { from: { kind: 'save', token: found.find(x => x.from === 'Mine').token } })), root = hosting.root(id)
        assert.equal(await readFile(join(root, 'world', 'region', 'r.0.0.mca'), 'utf8'), 'chunks'); assert.equal(await there(join(root, 'world', 'session.lock')), false); assert.ok(await there(join(from, 'level.dat')))
        await assert.rejects(async () => hosting.create(await wish(w, { from: { kind: 'save', token: '../../x' } })), code('BAD_INPUT'))
        // a zip with the world somewhere inside
        change.picks['world-zip'] = join(w.home, 'w.zip'); await pack(change.picks['world-zip'], [{ way: 'download/Castle/level.dat', data: level('Castle', '26.4.1') }, { way: 'download/Castle/region/r.0.0.mca', data: 'castle' }, { way: 'download/readme.txt', data: 'x' }])
        const { name } = await hosting.bringWorld(id, (await hosting.pick('world-zip')).token, true); assert.equal(name, 'world 2'); let all = await hosting.worlds(id); assert.deepEqual(all.map(x => [x.name, x.on, x.title]), [['world 2', true, 'Castle'], ['world', false, 'My world']])
        await mkdir(join(root, 'world_nether', 'DIM-1'), { recursive: true }); await writeFile(join(root, 'world_nether', 'level.dat'), 'x')
        await hosting.world(id, 'rename', 'world', 'Home'); await hosting.world(id, 'use', 'Home'); assert.ok(await there(join(root, 'Home_nether', 'DIM-1'))); await hosting.world(id, 'copy', 'Home'); assert.equal(await hosting.world(id, 'nether', 'Home'), true); assert.equal(await hosting.world(id, 'end', 'Home'), false); assert.equal(await there(join(root, 'Home_nether')), false)
        await hosting.world(id, 'delete', 'world 2'); await hosting.world(id, 'new', 'Fresh', { seed: 'abc', type: 'minecraft:flat' }); all = await hosting.worlds(id); assert.deepEqual(all.map(x => [x.name, x.on, !!x.coming]), [['Fresh', true, true], ['Home', false, false], ['Home copy', false, false]])
        for (const [what, name, more] of [['delete', '../..'], ['rename', 'Home', 'a/b'], ['rename', 'Home', 'Home copy'], ['use', 'nothing'], ['x', 'Home']]) await assert.rejects(hosting.world(id, what, name, more), /./, what)
        const out = join(w.home, 'out.zip'); change.save = () => out; await hosting.handWorld(id, 'Home'); assert.deepEqual((await names(out)).sort(), ['Home/level.dat', 'Home/region/r.0.0.mca'])
        change.picks.world = join(w.home, 'games'); await assert.rejects(async () => hosting.bringWorld(id, (await hosting.pick('world')).token), code('WORLD_NONE'))
    } finally { await w.close() }
})

test('backups: of a running server, brought back, and into a new one', async () => {
    const change = { picks: {} }, w = await world(change), { hosting } = w.launcher
    try {
        const { id } = await hosting.create(await wish(w)), root = hosting.root(id), at = join(root, 'world', 'house.txt')
        await hosting.start(id); await hosting.upTo(id); await writeFile(at, 'first'); await hosting.backup(id)
        await until('the server may write again', () => /heard save-off[^]*Saved the game[^]*heard save-on/.test(hosting.console(id).map(x => x.text).join('\n')))
        const [first] = await hosting.backups(id), path = join(hosting.folder(id), 'backups', first.file), inside = await names(path); assert.equal(first.why, 'manual'); assert.ok(inside.includes('world/house.txt') && inside.includes('radhey-server.json') && !inside.includes('server.jar'), inside.join())
        await assert.rejects(async () => hosting.restore(id, first.file), code('HOST_ON')); await hosting.stop(id)
        await writeFile(at, 'second'); await writeFile(join(root, 'new.txt'), 'x'); await hosting.restore(id, first.file)
        assert.equal(await readFile(at, 'utf8'), 'first'); assert.equal(await there(join(root, 'new.txt')), false); assert.ok(await there(join(root, 'server.jar'))); assert.deepEqual((await hosting.backups(id)).map(x => x.why).sort(), ['before', 'manual']); assert.deepEqual((await readdir(hosting.folder(id))).filter(x => /restoring|replaced/.test(x)), [])
        // a damaged one changes nothing
        await writeFile(join(hosting.folder(id), 'backups', '2026-01-01 00-00-00 manual.zip'), 'no zip'); await assert.rejects(hosting.restore(id, '2026-01-01 00-00-00 manual.zip'), code('BACKUP_BROKEN')); assert.equal(await readFile(at, 'utf8'), 'first')
        await assert.rejects(async () => hosting.restore(id, '../server.json'), code('BAD_INPUT'))
        change.picks.backup = path; const pick = await hosting.pick('backup'); assert.deepEqual([pick.found.kind, pick.found.version], ['paper', '26.4.1'])
        const two = await hosting.create(await wish(w, { name: 'Second', from: { kind: 'backup', token: pick.token } })); assert.equal(await readFile(join(hosting.root(two.id), 'world', 'house.txt'), 'utf8'), 'first'); assert.notEqual(parse(await readFile(join(hosting.root(two.id), 'server.properties'), 'utf8'))['server-port'], String(hosting.get(id).port))
        // by the clock, and only the newest are kept
        await hosting.change(id, { keep: 1, tasks: [{ what: 'backup', every: 1 }, { what: 'command', every: 2, command: 'say hi\nstop' }] }); await hosting.start(id); await hosting.upTo(id)
        for (const hours of [1.1, 2.3]) { await hosting.clock(Date.now() + hours * 36e5); await until('backup done', () => !w.launcher.job) ; await new Promise(go => setTimeout(go, 1100)) }
        await until('one automatic backup', async () => (await hosting.backups(id)).filter(x => x.why === 'auto').length === 1); assert.ok(hosting.console(id).some(x => /heard say hi stop/.test(x.text)))
        await assert.rejects(hosting.change(id, { tasks: [{ what: 'backup', at: '25:00' }] }), code('BAD_INPUT'))
        const copy = await hosting.stop(id).then(() => hosting.twin(id)); assert.equal(await there(join(hosting.root(copy.id), 'world')), false); assert.ok(await there(join(hosting.root(copy.id), 'server.jar')))
    } finally { await w.close() }
})

test('mods: on the server, for the friends and in the own game', async () => {
    const change = { picks: {} }, w = await world(change), { hosting } = w.launcher
    try {
        const jar = async (name, about) => { const path = join(w.home, name); await pack(path, [{ way: 'fabric.mod.json', data: JSON.stringify(about) }]); return path }
        w.files.set('/mods/projects', w.files.get('/mods/projects').map(x => ({ ...x, client_side: x.id === 'alone' ? 'unsupported' : 'required', server_side: 'required' })))
        const { id } = await hosting.create(await wish(w, { kind: 'fabric' })); assert.deepEqual((await hosting.addAddon(id, 'one')).sort(), ['Mod one', 'The API']); await hosting.addAddon(id, 'alone')
        const asked = w.asked.length; await hosting.findAddons(id, 'x'); assert.match(w.asked[asked].query.get('facets'), /server_side:required/)
        change.picks.jar = await jar('hud.jar', { id: 'hud', name: 'Hud', environment: 'client' }); await assert.rejects(hosting.bringAddon(id), code('MOD_SIDE'))
        change.picks.jar = await jar('own.jar', { id: 'own', name: 'Own mod', version: '2', environment: '*' }); assert.equal(await hosting.bringAddon(id), 'Own mod')
        await writeFile(join(w.home, 'x.jar'), 'nothing'); change.picks.jar = join(w.home, 'x.jar'); await assert.rejects(hosting.bringAddon(id), code('MOD_FILE'))
        assert.deepEqual((await hosting.addons(id)).map(x => x.title), ['Alone', 'Mod one', 'Own mod', 'The API'])
        // join: first the question, then the server, then the game with the same files
        await assert.rejects(hosting.join(id), code('NOT_SIGNED_IN')); await w.launcher.signIn()
        const { ask } = await hosting.join(id); assert.equal(ask.instance, null); assert.deepEqual(ask.missing.map(x => x.title), ['Mod one', 'Own mod', 'The API']); assert.equal(hosting.live.size, 0)
        const ended = once(w.launcher, 'ended'), { instance } = await hosting.join(id, true); await ended; assert.equal(hosting.list()[0].state, 'running')
        assert.deepEqual((await readdir(join(w.launcher.instances.game(instance), 'mods'))).sort(), ['api.jar', 'one.jar', 'own.jar']); assert.match(await readFile(join(w.launcher.instances.game(instance), 'called.txt'), 'utf8'), new RegExp(`--server\\n127\\.0\\.0\\.1\\n--port\\n${hosting.get(id).port}\\n`))
        const again = once(w.launcher, 'ended'); assert.deepEqual(await hosting.join(id), { instance }); await again
        // the pack for friends, and what their launcher makes of it
        const sum = x => w.files.get(`/mods/project/${x}/version`), known = JSON.parse(sum('one'))[0]; w.rules.push((url, body, r) => { if (url.pathname !== '/mods/version_files') return false; const { hashes } = JSON.parse(body), file = known.files[0]; r.end(JSON.stringify(hashes.includes(file.hashes.sha512) ? { [file.hashes.sha512]: { ...known, files: [{ ...file, hashes: { ...file.hashes, sha1: '0'.repeat(40) } }] } } : {})); return true })
        const out = join(w.home, 'friends.mrpack'); change.save = () => out; assert.equal((await hosting.share(id)).mods, 3); assert.deepEqual((await names(out)).sort(), ['modrinth.index.json', 'overrides/mods/api.jar', 'overrides/mods/own.jar'])
        change.picks.pack = out; const friend = await w.launcher.bringPack(); assert.deepEqual((await readdir(join(w.launcher.instances.game(friend.id), 'mods'))).sort(), ['api.jar', 'one.jar', 'own.jar'])
        // and a server from a modpack: only what belongs on a server
        modpack(w, 'good'); w.rules.length = 0; const two = await hosting.create(await wish(w, { name: 'From a pack', from: { kind: 'pack', project: 'good' } })); assert.deepEqual([hosting.get(two.id).version, (await readdir(join(hosting.root(two.id), 'mods'))).sort(), await there(join(hosting.root(two.id), 'config', 'a.txt'))], ['26.4.1', ['one.jar', 'server.jar'], true])
        const three = await hosting.create(await wish(w, { name: 'From mine', kind: 'fabric', from: { kind: 'instance', id: instance } })); assert.deepEqual((await readdir(join(hosting.root(three.id), 'mods'))).sort(), ['api.jar', 'one.jar', 'own.jar'])
    } finally { await w.close() }
})

test('files and settings: only inside, only text, only what is allowed', async () => {
    const w = await world(), { hosting } = w.launcher
    try {
        const { id } = await hosting.create(await wish(w)); assert.deepEqual((await hosting.files(id)).map(x => x.name), ['eula.txt', 'server.jar', 'server.properties'])
        await hosting.writeFile(id, 'server.properties', 'a=1\n'); assert.equal(await hosting.file(id, 'server.properties'), 'a=1\n')
        for (const run of [() => hosting.file(id, '../server.json'), () => hosting.file(id, 'server.jar'), () => hosting.writeFile(id, '../../x.txt', 'x'), () => hosting.dropFile(id, '..'), () => hosting.files(id, '../..')]) await assert.rejects(async () => run(), code('BAD_INPUT'))
        await hosting.change(id, { name: 'New name', memory: 2048, jvm: '-Dx=1', port: await hosting.port(24000), settings: { 'online-mode': 'false', motd: 'b' } }); const now = await hosting.settings(id); assert.deepEqual([now.values.motd, now.jvm, hosting.get(id).name], ['b', '-Dx=1', 'New name']); assert.ok(!(await hosting.file(id, 'server.properties')).includes('online-mode'))
        for (const bad of [{ memory: 12 }, { port: 80 }, { settings: { gamemode: 'x' } }]) await assert.rejects(hosting.change(id, bad), code('BAD_INPUT')); await assert.rejects(hosting.change(id, { jvm: '-javaagent:x' }), code('JAVA_OPTIONS'))
        await hosting.reinstall(id, { kind: 'purpur' }); assert.equal(hosting.get(id).kind, 'purpur'); assert.equal((await hosting.backups(id))[0].why, 'before'); assert.throws(() => hosting.reinstall(id, { kind: 'fabric' }), code('BAD_INPUT'))
        // the same servers after the launcher was closed
        const later = await w.make(); assert.deepEqual(later.hosting.list().map(x => [x.id, x.state, x.memory]), [[id, 'offline', 2048]])
        await hosting.remove(id); assert.equal(await there(join(hosting.home, id)), false)
    } finally { await w.close() }
})
