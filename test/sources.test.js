/* Where things come from: plugins of Hangar and SpigotMC, data packs, newer versions, and a whole server over SFTP. */
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { pack } from '../src/core/pack.js'
import { parse } from '../src/core/properties.js'
import { NOT_NEEDED, placeOf } from '../src/core/sftp.js'
import { code, there, wish } from './hosting.js'
import { far } from './sftp.js'
import { sha, world } from './world.js'

const jar = async (w, name, text) => { const at = join(w.home, `${name}.zip`); await pack(at, [{ way: 'plugin.yml', data: text }]); return readFile(at) }

test('Hangar: what a plugin needs comes along, and only files of its own server', async () => {
    const w = await world(), { hosting } = w.launcher
    try {
        const { id } = await hosting.create(await wish(w)), root = hosting.root(id), one = Buffer.from('first'), two = Buffer.from('second')
        assert.deepEqual(hosting.places(id), ['modrinth', 'hangar', 'spigot'])
        w.put('/hangar-files/one.jar', one); w.put('/hangar-files/two.jar', two)
        const version = (name, file, data, needs = []) => ({ result: [{ name: '9-snapshot', channel: { name: 'Snapshot' }, downloads: {} }, { name, channel: { name: 'Release' }, downloads: { PAPER: { fileInfo: { name: file, sizeBytes: data.length, sha256Hash: sha(data, 'sha256') }, downloadUrl: `${w.base}/hangar-files/${file}` } }, pluginDependencies: { PAPER: needs } }] })
        w.put('/hangar/projects', { pagination: { count: 41 }, result: [{ name: 'One', namespace: { owner: 'me', slug: 'One' }, description: 'About', stats: { downloads: 7 }, avatarUrl: 'https://elsewhere.example/x.png' }] })
        w.put('/hangar/projects/One', { name: 'One', description: 'About' }); w.put('/hangar/projects/Two', { name: 'Two', description: 'Base' })
        w.put('/hangar/projects/One/versions', version('1.0', 'one.jar', one, [{ name: 'Two', required: true }, { name: 'Maybe', required: false }, { name: 'Far', required: true, externalUrl: 'https://x.example' }])); w.put('/hangar/projects/Two/versions', version('2.0', 'two.jar', two))
        const found = await hosting.findAddons(id, 'one', 0, 'hangar'); assert.equal(found.total, 41); assert.deepEqual(found.mods[0], { id: 'One', title: 'One', author: 'me', text: 'About', downloads: 7, icon: null }); assert.equal(w.asked.at(-1).query.get('version'), '26.4.1'); assert.equal(w.asked.at(-1).query.get('platform'), 'PAPER')
        assert.deepEqual(await hosting.addAddon(id, 'One', 'hangar'), ['One', 'Two']); const all = await hosting.addons(id); assert.deepEqual(all.map(x => [x.file, x.title, x.from, x.hangar, x.on]).sort(), [['one.jar', 'One', 'Hangar', 'One', true], ['two.jar', 'Two', 'Hangar', 'Two', true]])
        // a newer file takes the place of the old one
        const next = Buffer.from('newer'); w.put('/hangar-files/one-2.jar', next); w.put('/hangar/projects/One/versions', version('2.0', 'one-2.jar', next)); await hosting.addAddon(id, 'One', 'hangar'); assert.deepEqual((await readdir(join(root, 'plugins'))).filter(x => /\.jar$/.test(x)).sort(), ['one-2.jar', 'two.jar'])
        // a file on another website, and one that is not what it says
        w.put('/hangar/projects/Far', { name: 'Far' }); w.put('/hangar/projects/Far/versions', { result: [{ name: '1', channel: { name: 'Release' }, downloads: { PAPER: { externalUrl: 'https://x.example/far' } } }] }); await assert.rejects(hosting.addAddon(id, 'Far', 'hangar'), code('PLUGIN_ELSEWHERE'))
        w.put('/hangar/projects/Two/versions', version('3.0', 'two.jar', Buffer.from('other!'))); w.put('/hangar/projects/Two/versions', { ...version('3.0', 'three.jar', Buffer.from('other!')) }); w.put('/hangar-files/three.jar', 'forged'); await assert.rejects(hosting.addAddon(id, 'Two', 'hangar'), code('CHECKSUM')); assert.ok(await there(join(root, 'plugins', 'two.jar')), 'the old one is still there')
        assert.throws(() => hosting.findAddons(id, '', 0, 'elsewhere'), code('BAD_INPUT')); await assert.rejects(async () => hosting.addAddon(id, '../x', 'hangar'), code('BAD_INPUT'))
        const fabric = await hosting.create(await wish(w, { kind: 'fabric' })); assert.deepEqual(hosting.places(fabric.id), ['modrinth'])
    } finally { await w.close() }
})

test('SpigotMC: the file is opened before it goes into the folder', async () => {
    const w = await world(), { hosting } = w.launcher
    try {
        const { id } = await hosting.create(await wish(w)), root = hosting.root(id), item = (n, more) => ({ id: n, name: `Shop ${n}`, tag: 'A shop', testedVersions: ['1.21'], downloads: 5, external: false, premium: false, file: { type: '.jar' }, icon: { data: '' }, ...more })
        w.put('/spiget/search/resources/shop', [item(7), item(8, { premium: true }), item(9, { external: true })]); w.put('/spiget/resources/7', item(7)); w.put('/spiget/resources/7/versions/latest', { name: '2.5' }); w.put('/spiget/resources/9', item(9, { external: true }))
        const found = await hosting.findAddons(id, 'shop', 0, 'spigot'); assert.deepEqual([found.mods.map(x => x.id), found.next], [['7'], null])
        w.put('/spiget-files/7.jar', await jar(w, 'shop', 'name: Shop\nversion: 2.5\nmain: a.B\n')); assert.deepEqual(await hosting.addAddon(id, '7', 'spigot'), ['Shop'])
        const [one] = await hosting.addons(id); assert.deepEqual([one.file, one.title, one.version, one.from, one.spigot], ['Shop-2.5.jar', 'Shop', '2.5', 'SpigotMC', 7])
        w.put('/spiget-files/7.jar', '<html>please wait</html>'); await assert.rejects(hosting.addAddon(id, '7', 'spigot')); assert.deepEqual((await readdir(join(root, 'plugins'))).filter(x => /jar/.test(x)), ['Shop-2.5.jar']); assert.deepEqual((await readdir(hosting.folder(id))).filter(x => /^draft/.test(x)), [])
        await assert.rejects(hosting.addAddon(id, '9', 'spigot'), code('PLUGIN_ELSEWHERE'))
    } finally { await w.close() }
})

test('data packs have a shelf of their own; newer versions are found by the checksum', async () => {
    const change = { picks: {} }, w = await world(change), { hosting, kit } = w.launcher
    try {
        const { id } = await hosting.create(await wish(w)), folder = join(hosting.root(id), 'world', 'datapacks'), good = join(w.home, 'Tree cutter.zip'), bad = join(w.home, 'bad.zip')
        await pack(good, [{ way: 'pack.mcmeta', data: '{"pack":{"pack_format":48,"description":"Cuts §atrees"}}' }]); await pack(bad, [{ way: 'inner/pack.mcmeta', data: '{}' }])
        change.picks['world-zip'] = bad; await assert.rejects(kit.bringPack(id), code('PACK_FILE')); change.picks['world-zip'] = good; assert.equal(await kit.bringPack(id), 'Tree cutter')
        assert.deepEqual((await kit.listPacks(id)).map(x => [x.file, x.title, x.text, x.on]), [['Tree cutter.zip', 'Tree cutter', 'Cuts trees', true]]); await kit.turnPack(id, 'Tree cutter.zip', false); assert.deepEqual(await readdir(folder), ['Tree cutter.zip.disabled'])
        await kit.findPacks(id, 'tree', 0); const { query } = w.asked.at(-1); assert.match(query.get('facets'), /datapack/); assert.ok(!/plugin|"project_type:mod"/.test(query.get('facets')))
        const data = await readFile(good); w.put('/cdn/two.zip', data); w.put('/mods/project/two/version', [{ id: 'v', project_id: 'two', version_number: '3', version_type: 'release', loaders: ['datapack'], game_versions: ['26.4.1'], dependencies: [], files: [{ primary: true, filename: 'two.zip', url: `${w.base}/cdn/two.zip`, size: data.length, hashes: { sha512: sha(data, 'sha512') } }] }]); w.put('/mods/projects', [{ id: 'two', slug: 'two', title: 'Two', description: 'x' }])
        await kit.addPack(id, 'two'); assert.deepEqual((await kit.listPacks(id)).map(x => x.file).sort(), ['Tree cutter.zip', 'two.zip']); await kit.removePack(id, 'Tree cutter.zip'); assert.deepEqual(await readdir(folder), ['two.zip']); await assert.rejects(kit.removePack(id, '../level.dat'))
        assert.deepEqual(await hosting.addons(id), [], 'the plugins do not know them')
    } finally { await w.close() }
    const v = await world()
    try {
        const { id } = await v.launcher.hosting.create(await wish(v)); await v.launcher.hosting.addAddon(id, 'one'); const old = sha('mod one', 'sha512')
        v.put('/mods/version_files/update', { [old]: { version_number: '1.1', files: [{ hashes: { sha512: 'other' } }] } }); const news = await v.launcher.hosting.addonNews(id); assert.deepEqual(news.map(x => [x.project, x.now, x.next]), [['one', '1.0', '1.1']])
        const asked = JSON.parse(v.asked.findLast(x => x.path === '/mods/version_files/update').body); assert.deepEqual(asked.game_versions, ['26.4.1']); assert.ok(asked.hashes.includes(old))
        v.put('/mods/version_files/update', { [old]: { version_number: '1.0', files: [{ hashes: { sha512: old } }] } }); assert.deepEqual(await v.launcher.hosting.addonNews(id), [])
    } finally { await v.close() }
})

test('Importer: the address in every way hosts write it', () => {
    assert.deepEqual(placeOf('sftp://Node.Example.com:2022', 'me.1a2b'), { host: 'node.example.com', port: 2022, username: 'me.1a2b' }); assert.deepEqual(placeOf('sftp://me.1a2b@node.example.com:22/'), { host: 'node.example.com', port: 22, username: 'me.1a2b' }); assert.equal(placeOf('1.2.3.4', 'x').port, 2022)
    for (const bad of ['', 'a b', 'https://x.example', 'x:99999', '-x']) assert.throws(() => placeOf(bad, 'x'), code('SFTP_ADDRESS'), bad); assert.throws(() => placeOf('x.example'), code('SFTP_LOGIN'))
})

test('Importer: copies a server and only reads the other side', async () => {
    const w = await world(), { importer, hosting } = w.launcher, there_ = join(w.home, 'far')
    const files = { 'server.properties': 'motd=Far\nserver-port=25599\nonline-mode=true\nlevel-name=world\n', 'paper.jar': 'far program', 'bukkit.yml': 'x: 1',  'eula.txt': 'eula=true', 'world/level.dat': 'x', 'world/region/r.0.0.mca': 'c'.repeat(300000), 'world/session.lock': 'x', 'plugins/A.jar': 'a', 'plugins/locked.db': 'x', 'logs/latest.log': 'log', 'libraries/x.jar': 'x' }
    for (const [way, text] of Object.entries(files)) { await mkdir(join(there_, way, '..'), { recursive: true }); await writeFile(join(there_, way), text) }
    await mkdir(join(there_, 'secret'))
    const host = await far(there_); let server = await host.start()
    try {
        const wish_ = { address: `127.0.0.1:${server.port}`, user: 'me.1a2b', password: 'right' }
        // nobody has seen this key before, so the password stays here
        let print = null; await assert.rejects(importer.connect(wish_), error => { print = error.more; return code('SFTP_KEY')(error) }); assert.match(print, /^SHA256:/); assert.deepEqual(host.seen.tries, [])
        await assert.rejects(importer.connect({ ...wish_, password: 'wrong', trust: print }), code('SFTP_LOGIN'))
        const at = await importer.connect({ ...wish_, trust: print }); assert.equal(at.server, true); assert.equal(at.way, '/'); assert.deepEqual(at.files.filter(x => !x.needed).map(x => x.name).sort(), ['libraries', 'logs']); assert.ok(NOT_NEEDED.includes('cache'))
        const saved = await readFile(join(w.launcher.home, 'sftp-keys.json'), 'utf8'); assert.ok(saved.includes(print) && !saved.includes('right') && !saved.includes('me.1a2b'))
        await assert.rejects(importer.list(at.token, '/secret'), code('SFTP_REFUSED')); assert.equal((await importer.list(at.token, '/world')).server, false); assert.equal((await importer.list(at.token, '/../..')).way, '/')
        for (const bad of [[], ['..'], ['a/b'], [null]]) assert.throws(() => importer.take(at.token, '/', bad), code('BAD_INPUT'))
        await mkdir(join(there_, '.fabric')); assert.equal((await importer.take(at.token, '/', ['server.properties'])).found.kind, 'fabric')
        const got = await importer.take(at.token, '/', ['server.properties', 'paper.jar', 'eula.txt', 'world', 'plugins', 'bukkit.yml']); assert.deepEqual(got.left, ['plugins/locked.db']); assert.equal(got.files, 7); assert.equal(got.found.kind, 'paper')
        const { id } = await hosting.create(await wish(w, { settings: {}, from: { kind: 'server', token: got.token } })), root = hosting.root(id)
        assert.equal((await stat(join(root, 'world', 'region', 'r.0.0.mca'))).size, 300000); assert.equal(await readFile(join(root, 'plugins', 'A.jar'), 'utf8'), 'a'); assert.equal(parse(await readFile(join(root, 'server.properties'), 'utf8')).motd, 'Far'); assert.equal(await there(join(root, 'world', 'session.lock')), false)
        assert.deepEqual(await readdir(join(w.launcher.folder, 'imports')).catch(() => []), [], 'the copy in between is gone'); assert.equal(host.seen.wrote, 0)
        importer.close(at.token); assert.throws(() => importer.at(at.token), code('SFTP_GONE'))
        // the same address with another key: stop, before the password is out
        const { port } = server; await server.end(); server = await host.forged(); host.seen.tries.length = 0
        await writeFile(join(w.launcher.home, 'sftp-keys.json'), JSON.stringify({ [`127.0.0.1:${server.port}`]: print })); await assert.rejects(importer.connect({ ...wish_, address: `127.0.0.1:${server.port}` }), code('SFTP_CHANGED')); assert.deepEqual(host.seen.tries, [])
        await assert.rejects(importer.connect({ ...wish_, address: `127.0.0.1:${port === server.port ? 1 : port}` }), code('SFTP_OFF'))
    } finally { importer.closeAll(); await server.end(); await w.close() }
})
