/* The add-ons of the panel on a server of this computer: what they find, what they change, and what they leave alone. */
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { nbt, writeNbt } from '../src/addons/lib/nbt.js'
import { columnAt, paintRegion } from '../src/addons/map/paint.js'
import { readRegion } from '../src/addons/map/region.js'
import { fileName } from '../src/core/kit.js'
import { pack } from '../src/core/pack.js'
import { parse } from '../src/core/properties.js'
import { code, there, until, wish } from './hosting.js'
import { world } from './world.js'

const { compound, list, string, int, byte, float, double } = nbt, ID = '11111111-2222-3333-4444-555555555555'
const put = async (at, data) => { await mkdir(join(at, '..'), { recursive: true }); await writeFile(at, data) }
/* A server that has no program yet is enough for most of this */
const made = async (w, more) => { const { id } = await w.launcher.hosting.create(await wish(w, more)); return { id, root: w.launcher.hosting.root(id), kit: w.launcher.kit } }
const many = (...all) => list(10, all.map(x => compound(x))), numbers = (...all) => list(6, all.map(double))

test('names of files', () => {
    for (const bad of ['', '..', '.', 'a/b', 'a\\b', 'con', 'NUL.txt', 'x.', 'x ', 'a:b', 'a\nb', 'x'.repeat(121)]) if (bad.trim() !== 'x') assert.throws(() => fileName(bad), code('FILE_NAME'), JSON.stringify(bad))
    assert.deepEqual(['.env', 'नमस्ते.txt', ' a b.yml '].map(fileName), ['.env', 'नमस्ते.txt', 'a b.yml'])
})

test('Lag Analyzer: judges the settings, and changes only what it judged', async () => {
    const w = await world(), { hosting } = w.launcher
    try {
        const { id, root, kit } = await made(w)
        await writeFile(join(root, 'server.properties'), `${await readFile(join(root, 'server.properties'), 'utf8')}\nview-distance=24\nsimulation-distance=20\n`)
        const T = i => `[12:0${i}:00] [Server thread/WARN]: Can't keep up! Is the server overloaded? Running ${3000 * (i + 1)}ms or ${60 * (i + 1)} ticks behind`
        await put(join(root, 'logs', 'latest.log'), [T(0), '[12:00:30] [Server thread/INFO]: nothing', T(1), T(2)].join('\n'))
        const found = await kit.lag(id); assert.equal(found.log.count, 3); assert.equal(found.log.worst.behindMs, 9000); assert.equal(found.spark, true); assert.ok(found.checked > 0)
        const wide = found.findings.filter(x => x.file === 'server' || /distance/.test(x.key)); assert.ok(wide.length >= 1, JSON.stringify(found.findings.map(x => x.key)))
        const keys = await kit.setLag(id, wide.map(x => x.id)); assert.deepEqual(keys, wide.map(x => x.key))
        const now = parse(await readFile(join(root, 'server.properties'), 'utf8')); for (const x of wide) assert.equal(now[x.key], String(x.suggested)); assert.equal(now.motd, 'Hello')
        // the file as it was before can be had back
        const [{ time }] = await kit.versions(id, 'server.properties'); assert.match(await kit.version(id, 'server.properties', time), /view-distance=24/)
        await assert.rejects(kit.setLag(id, ['nothing-like-this']), code('BAD_INPUT')); assert.equal(await kit.lagNow(id), null)
        await assert.rejects(kit.profile(id), code('HOST_OFF'))
        await hosting.start(id); await hosting.upTo(id); await assert.rejects(kit.setLag(id, wide.map(x => x.id)), code('HOST_ON'))
        const live = await kit.lagNow(id); assert.deepEqual(live.rates, [{ window: '1m', tps: 20 }, { window: '5m', tps: 19.5 }, { window: '15m', tps: 18.25 }]); assert.deepEqual(live.table[0], { window: '5s', avg: 61.5, min: 40, max: 210 }); assert.equal(live.mspt, 61.5)
        assert.ok(!hosting.console(id).some(x => /TPS from|tick times|61\.5/.test(x.text)), 'the questions stay out of the console')
        assert.throws(() => kit.showProfile(id), code('BAD_INPUT')); assert.equal(await kit.profile(id), 'https://spark.lucko.me/AbCdEf1234'); kit.showProfile(id); assert.equal(w.seen.opened.at(-1), 'https://spark.lucko.me/AbCdEf1234')
        await hosting.stop(id); await hosting.change(id, { settings: { motd: 'no spark' } }); await hosting.start(id); await hosting.upTo(id); await assert.rejects(kit.profile(id), code('SPARK_NONE'))
    } finally { await w.close() }
})

test('Crash Doctor: finds the reason and switches the plugin off', async () => {
    const w = await world(), { hosting } = w.launcher
    try {
        const { id, root, kit } = await made(w)
        assert.deepEqual([(await kit.crash(id)).verdict, (await kit.crash(id)).files], ['clear', []])
        await put(join(root, 'plugins', 'BadShop-1.2.jar'), 'x'); await put(join(root, 'plugins', 'Other.jar'), 'x')
        await put(join(root, 'logs', 'latest.log'), ['[12:00:01] [Server thread/INFO]: Starting minecraft server version 26.4.1', '[12:00:03] [Server thread/ERROR]: Error occurred while enabling BadShop v1.2 (Is it up to date?)', 'java.lang.NoClassDefFoundError: net/milkbowl/vault/economy/Economy', '\tat com.example.badshop.BadShop.onEnable(BadShop.java:20) ~[BadShop-1.2.jar:?]', '[12:00:04] [Server thread/INFO]: Done (3.1s)! For help, type "help"'].join('\n'))
        const said = await kit.crash(id), one = said.found[0]; assert.ok(one, JSON.stringify(said)); assert.ok(said.report.includes('Test server')); assert.ok(!said.report.includes(w.home), 'no folder of the computer in the report')
        const off = said.found.flatMap(x => x.actions).find(x => x.kind === 'disable-plugin'); assert.deepEqual(off.jar, { state: 'on', file: 'BadShop-1.2.jar' })
        assert.equal(await kit.switchOff(id, off.plugin, off.file), 'BadShop-1.2.jar'); assert.deepEqual((await readdir(join(root, 'plugins'))).sort(), ['BadShop-1.2.jar.disabled', 'Other.jar'])
        await assert.rejects(kit.switchOff(id, off.plugin, off.file), code('MOD_LOST')); await assert.rejects(kit.switchOff(id, '../../x'), code('MOD_LOST'))
        // an older report of a crash, packed logs too
        await put(join(root, 'crash-reports', 'crash-2026-12-01_10.00.00-server.txt'), '---- Minecraft Crash Report ----\n\nTime: 2026-12-01 10:00:00\nDescription: Exception in server tick loop\n\njava.lang.OutOfMemoryError: Java heap space\n\tat a.b.C.d(C.java:1)\n')
        await put(join(root, 'logs', '2026-12-01-1.log.gz'), gzipSync('[10:00:00] [Server thread/ERROR]: old')); const old = new Date('2026-12-01T10:00:00'); await utimes(join(root, 'crash-reports', 'crash-2026-12-01_10.00.00-server.txt'), old, old)
        const all = await kit.crash(id), file = all.files[0]; assert.match(file.name, /crash-2026-12-01/); const then = await kit.crash(id, file.id); assert.equal(then.choice, file.id); assert.equal(then.verdict, 'cause'); assert.match(JSON.stringify(then.found[0]), /memory/i)
        assert.equal((await kit.crash(id, '/../../secret')).choice === '/../../secret', false)
        // a server that dies right away only spoke to the console
        await hosting.change(id, { settings: { motd: 'memory' } }); await hosting.start(id).catch(() => {}); await until('the end', () => hosting.list()[0].state === 'crashed'); assert.equal((await kit.crash(id, 'live')).crashed, true)
    } finally { await w.close() }
})

test('World Map: regions, spawn, players and markers', async () => {
    const w = await world()
    try {
        const { id, root, kit } = await made(w), at = join(root, 'world')
        const empty = await kit.map(id); assert.deepEqual([empty.places, empty.players, empty.markers, empty.spawn], [[], [], [], null])
        await put(join(at, 'level.dat'), await writeNbt(compound({ Data: compound({ LevelName: string('Valley'), SpawnX: int(8), SpawnY: int(70), SpawnZ: int(-20), BorderSize: double(2000), BorderCenterX: double(5), BorderCenterZ: double(6) }) })))
        const big = Buffer.alloc(12288); await put(join(at, 'region', 'r.0.0.mca'), big); await put(join(at, 'region', 'r.-1.0.mca'), big); await put(join(at, 'region', 'r.1.0.mca'), Buffer.alloc(8192)); await put(join(at, 'region', 'evil.mca'), big)
        await put(join(root, 'world_nether', 'DIM-1', 'region', 'r.0.0.mca'), big); await put(join(root, 'world_nether', 'level.dat'), 'x')
        await put(join(at, 'playerdata', `${ID}.dat`), await writeNbt(compound({ Pos: numbers(10.5, 64, -3.5), Dimension: string('minecraft:the_nether'), Health: float(12), foodLevel: int(17), XpLevel: int(30), playerGameType: int(0), Inventory: many({ Slot: byte(0), id: string('minecraft:diamond_sword'), count: int(1) }, { Slot: byte(9), id: string('minecraft:dirt'), count: int(64) }), EnderItems: many() })))
        await writeFile(join(root, 'usercache.json'), JSON.stringify([{ name: 'Steve', uuid: ID }]))
        const map = await kit.map(id); assert.deepEqual(map.spawn, { x: 8, y: 70, z: -20, dimension: 'overworld' }); assert.deepEqual(map.border, { size: 2000, x: 5, z: 6 })
        assert.deepEqual(map.places.map(x => [x.dimension, x.way, x.regions.map(y => y.name).sort()]), [['overworld', 'world/region', ['r.-1.0.mca', 'r.0.0.mca']], ['the_nether', 'world_nether/DIM-1/region', ['r.0.0.mca']]])
        assert.deepEqual(map.players.map(x => [x.name, x.online, x.place.dimension, Math.floor(x.place.x)]), [['Steve', false, 'the_nether', 10]])
        assert.equal((await kit.region(id, 'world/region', 'r.0.0.mca')).length, 12288)
        for (const [way, name] of [['world', 'level.dat'], ['../../region', 'r.0.0.mca'], ['world/region', '../level.dat'], ['world/region', 'evil.mca']]) await assert.rejects(kit.region(id, way, name), undefined, `${way} ${name}`)
        let marks = await kit.marker(id, { name: 'Base', x: 10, z: -5, world: 'world', dimension: 'overworld', tone: 'pink' }); assert.equal(marks[0].tone, 'blue'); marks = await kit.marker(id, { ...marks[0], name: 'Home' }); assert.deepEqual([marks.length, marks[0].name], [1, 'Home']); assert.equal((await kit.map(id)).markers.length, 1)
        await assert.rejects(kit.marker(id, { name: 'x', x: 1.5, z: 0, world: 'world' }), code('BAD_INPUT')); assert.deepEqual(await kit.marker(id, { id: marks[0].id, gone: true }), [])
        // the same player, in full
        await put(join(at, 'stats', `${ID}.json`), JSON.stringify({ stats: { 'minecraft:custom': { 'minecraft:deaths': 3, 'minecraft:play_time': 72000 }, 'minecraft:mined': { 'minecraft:stone': 900 } } }))
        await put(join(at, 'advancements', `${ID}.json`), JSON.stringify({ 'minecraft:story/mine_stone': { criteria: { x: '2026-12-01 10:00:00 +0000' }, done: true }, DataVersion: 4189 }))
        const all = await kit.profileOf(id, 'steve'); assert.deepEqual([all.uuid, all.file.health, all.file.food], [ID, 12, 17]); assert.match(JSON.stringify(all.file), /[Dd]iamond.?[Ss]word/); assert.ok(all.stats); assert.ok(all.advancements)
        assert.equal(await kit.profileOf(id, 'Nobody'), null); await assert.rejects(kit.profileOf(id, '../x'), code('BAD_INPUT')); assert.equal(await kit.refresh(id), false)
    } finally { await w.close() }
})

test('the map draws what is in a region', async () => {
    const chunk = writeNbt(compound({ DataVersion: int(4189), Status: string('minecraft:full'), yPos: int(-4), sections: many({ Y: byte(4), block_states: compound({ palette: many({ Name: string('minecraft:grass_block') }) }), biomes: compound({ palette: list(8, [string('minecraft:plains')]) }) }) }), 'none')
    const raw = Buffer.from(await chunk), file = Buffer.alloc(8192 + Math.ceil((raw.length + 5) / 4096) * 4096)
    file.writeUInt32BE(2 << 8 | 1, 0); file.writeUInt32BE(raw.length + 1, 8192); file[8196] = 3; raw.copy(file, 8197)
    const read = await readRegion(new Uint8Array(file), 'surface'); assert.deepEqual([read.chunks, read.skipped], [1, 0]); const spot = columnAt(read, 3, 4); assert.deepEqual([spot.block, spot.y, spot.biome], ['grass_block', 79, 'plains'])
    const picture = paintRegion(read, true); assert.equal(picture.length, 512 * 512 * 4); assert.equal(picture[3], 255); assert.equal(picture[20 * 4 + 3], 0, 'nothing where no chunk is')
    // a broken chunk is counted and stops nothing
    file[8197] = 99; assert.equal((await readRegion(new Uint8Array(file), 'surface')).skipped, 1)
})

test('Server Config: every line of it, but not the port and not the check of accounts', async () => {
    const w = await world()
    try {
        const { id, root, kit } = await made(w); assert.equal((await kit.config(id)).values.motd, 'Hello')
        await kit.setConfig(id, { motd: '§aGreen\nsecond', 'max-players': '30', 'op-permission-level': '3', pvp: 'true', 'resource-pack': 'https://example.com/a.zip' })
        const now = parse(await readFile(join(root, 'server.properties'), 'utf8')); assert.deepEqual([now.motd, now['max-players'], now['op-permission-level'], now.pvp, now['resource-pack']], ['§aGreen\nsecond', '30', '3', 'true', 'https://example.com/a.zip']); assert.equal(now['online-mode'], 'true')
        for (const bad of [{ 'online-mode': 'false' }, { 'server-port': '1' }, { 'a b': '1' }, { 'level-seed': 'a\nonline-mode=false' }, { 'max-players': 5 }]) await assert.rejects(kit.setConfig(id, bad), code('BAD_INPUT'), JSON.stringify(bad))
        await assert.rejects(kit.setConfig(id, { 'level-name': '../x' }), code('WORLD_NAME'))
        const png = (a, b) => { const x = Buffer.alloc(60); x.write('\x89PNG\r\n\x1a\n', 'latin1'); x.writeUInt32BE(a, 16); x.writeUInt32BE(b, 20); return `data:image/png;base64,${x.toString('base64')}` }
        assert.equal(await kit.icon(id), null); await assert.rejects(kit.setIcon(id, png(32, 32)), code('ICON_BAD')); await assert.rejects(kit.setIcon(id, 'data:image/png;base64,aGVsbG8='), code('ICON_BAD')); await kit.setIcon(id, png(64, 64)); assert.equal(await kit.icon(id), png(64, 64)); assert.equal(await kit.dropIcon(id), true); assert.equal(await kit.icon(id), null)
    } finally { await w.close() }
})

test('game rules: read from the world, set now or with the next start', async () => {
    const w = await world(), { hosting } = w.launcher
    try {
        const { id, root, kit } = await made(w); await hosting.start(id); await hosting.upTo(id); await hosting.stop(id); assert.deepEqual(await kit.rules(id), [])
        await put(join(root, 'world', 'level.dat'), await writeNbt(compound({ Data: compound({ LevelName: string('x'), GameRules: compound({ keepInventory: string('false'), randomTickSpeed: string('3') }) }) })))
        assert.deepEqual(await kit.rules(id), [{ name: 'keepInventory', value: 'false', kind: 'bool' }, { name: 'randomTickSpeed', value: '3', kind: 'number' }])
        await kit.setRule(id, 'keepInventory', 'true'); assert.deepEqual((await kit.rules(id))[0], { name: 'keepInventory', value: 'true', kind: 'bool', waits: true })
        for (const [name, value] of [['a b', 'true'], ['x', 'true\nstop'], ['x', '1.5']]) await assert.rejects(kit.setRule(id, name, value), code('BAD_INPUT'))
        await hosting.start(id); await hosting.upTo(id); await until('the rule', () => hosting.console(id).some(x => /gamerule keepInventory true/.test(x.text)))
        await kit.setRule(id, 'randomTickSpeed', '10'); await until('the rule', () => hosting.console(id).some(x => /gamerule randomTickSpeed 10/.test(x.text)))
    } finally { await w.close() }
})

test('files: made, renamed, copied, packed, brought and linked', async () => {
    const change = { picks: {} }, w = await world(change)
    try {
        const { id, root, kit } = await made(w), out = join(w.home, 'outside'); await mkdir(out)
        await kit.fresh(id, '', 'config', true); await kit.fresh(id, 'config', 'a.yml', false); await assert.rejects(kit.fresh(id, 'config', 'A.YML', false), code('FILE_TAKEN')); await assert.rejects(kit.fresh(id, '', 'eula.txt', false), code('HOST_EULA')); await assert.rejects(kit.fresh(id, '../..', 'x', false))
        await kit.rename(id, 'config/a.yml', 'b.yml'); assert.equal(await kit.twice(id, 'config/b.yml'), 'b copy.yml'); assert.equal(await kit.twice(id, 'config/b.yml'), 'b copy 2.yml'); assert.equal(await kit.twice(id, 'config'), 'config copy'); assert.deepEqual((await readdir(join(root, 'config copy'))).sort(), ['b copy 2.yml', 'b copy.yml', 'b.yml']); await assert.rejects(kit.rename(id, 'config/b.yml', '../b.yml'), code('FILE_NAME')); await assert.rejects(kit.rename(id, 'config/b.yml', 'eula.txt'), code('HOST_EULA'))
        await w.launcher.hosting.writeFile(id, 'config/b.yml', 'one: 1'); await w.launcher.hosting.writeFile(id, 'config/b.yml', 'one: 2'); assert.equal(await kit.version(id, 'config/b.yml', (await kit.versions(id, 'config/b.yml'))[0].time), 'one: 1')
        assert.equal(await kit.fold(id, 'config'), 'config.zip'); assert.equal(await kit.unfold(id, 'config.zip'), 'config 2'); assert.equal(await readFile(join(root, 'config 2', 'config', 'b.yml'), 'utf8'), 'one: 2')
        // a zip whose names point out of the folder
        await pack(join(root, 'evil.zip'), [{ way: 'ok.txt', data: 'x' }, { way: '../../evil.txt', data: 'x' }]); await assert.rejects(kit.unfold(id, 'evil.zip')); assert.equal(await there(join(root, 'evil')), false); assert.equal(await there(join(root, '..', '..', 'evil.txt')), false)
        assert.equal(await kit.bring(id), false); await writeFile(join(out, 'mine.txt'), 'mine'); change.picks.file = join(out, 'mine.txt'); assert.equal(await kit.bring(id, 'config'), 'mine.txt'); assert.equal(await kit.bring(id, 'config'), 'mine 2.txt'); assert.ok(await there(join(out, 'mine.txt')))
        assert.deepEqual((await kit.find(id, 'MINE')).map(x => x.way).sort(), ['config/mine 2.txt', 'config/mine.txt']); assert.deepEqual(await kit.find(id, 'm'), [])
        w.put('/files/data%20one.txt', 'from far'); assert.equal(await kit.link(id, 'config', `${w.base}/files/data%20one.txt`), 'data one.txt'); assert.equal(await readFile(join(root, 'config', 'data one.txt'), 'utf8'), 'from far')
        for (const bad of ['http://example.com/a.zip', 'file:///c:/x', 'x']) await assert.rejects(kit.link(id, '', bad), code('LINK_BAD'), bad)
        // a world from a link
        await pack(join(out, 'w.zip'), [{ way: 'Castle/level.dat', data: await writeNbt(compound({ Data: compound({ LevelName: string('Castle') }) })) }, { way: 'Castle/region/r.0.0.mca', data: 'x' }]); w.put('/files/castle-map.zip', await readFile(join(out, 'w.zip')))
        const got = await kit.worldFrom(id, `${w.base}/files/castle-map.zip`); assert.ok(await there(join(root, got.name, 'level.dat'))); assert.equal(parse(await readFile(join(root, 'server.properties'), 'utf8'))['level-name'], got.name)
        w.put('/files/no.zip', 'no zip at all'); await assert.rejects(kit.worldFrom(id, `${w.base}/files/no.zip`)); assert.deepEqual((await readdir(w.launcher.hosting.folder(id))).filter(x => /^link-/.test(x)), [])
    } finally { await w.close() }
})

test('activity: what was done and what happened', async () => {
    const w = await world(), { hosting } = w.launcher
    try {
        const { id, kit } = await made(w)
        kit.done('writeFile', [id, 'a.txt', 'secret text'], true); kit.done('removeAddon', [id, 'x.jar'], undefined); kit.done('command', ['no-such-server', 'x'], true); kit.done('change', [id, { star: true }], true)
        await hosting.start(id); await hosting.upTo(id); hosting.command(id, 'join Steve'); await until('Steve', () => hosting.list()[0].players.length); hosting.command(id, 'leave Steve'); await until('nobody', () => !hosting.list()[0].players.length); await hosting.stop(id)
        const all = await until('the stop', async () => { const x = await kit.activity(id); return x[0]?.what === 'stop' && x }); assert.deepEqual(all.map(x => x.text), ['The server stopped', 'Steve left', 'Steve joined', 'The server was started', 'Saved a.txt', 'The server was made']); assert.ok(!JSON.stringify(all).includes('secret text'))
        assert.match(kit.startLine(id), /^java .*-Xmx1024M.* server\.jar nogui$/)
    } finally { await w.close() }
})

test('names on the internet are really asked for', async () => {
    const w = await world(), { kit } = w.launcher, none = async () => { throw Object.assign(new Error('none'), { code: 'ENODATA' }) }
    try {
        kit.resolver = { resolve4: async () => ['127.0.0.9'], resolve6: none, resolveCname: none, resolveSrv: async name => { assert.equal(name, '_minecraft._tcp.play.example.invalid'); return [{ name: 'node.example.invalid', port: 25570, priority: 0, weight: 5 }] } }
        assert.deepEqual(await kit.dns(' Play.Example.INVALID. '), { name: 'play.example.invalid', a: ['127.0.0.9'], aaaa: [], cname: [], srv: [{ name: 'node.example.invalid', port: 25570 }], online: null })
        for (const bad of ['', 'x', 'a..b', 'http://a.b', '-a.com', 'a.com/x', '1.2.3.4']) await assert.rejects(kit.dns(bad), code('DOMAIN_BAD'), bad)
        kit.resolver.resolve4 = async () => { throw Object.assign(new Error('t'), { code: 'ETIMEOUT' }) }; await assert.rejects(kit.dns('a.example.com'), code('OFFLINE'))
    } finally { await w.close() }
})
