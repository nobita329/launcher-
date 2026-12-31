/* Servers on this computer, with real processes: the "Java" of java.js plays a server that listens, answers and obeys. */
import assert from 'node:assert/strict'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import { advice, argumentsOf, jvmOf, lan, read, ruleName } from '../src/core/hosting.js'
import { edit, parse } from '../src/core/properties.js'
import { gameOf } from '../src/core/software.js'
import { worldName } from '../src/core/worlds.js'
import { code, there, until, wish } from './hosting.js'
import { once, world } from './world.js'

test('small parts: settings, versions, options, lines', () => {
    const text = '#Minecraft\r\nmotd=A\\u00fc\\: b\r\nserver-port=25565\r\nunknown=1\r\n'
    assert.deepEqual(parse(text), { motd: 'Aü: b', 'server-port': '25565', unknown: '1' })
    const next = edit(text, { motd: 'नमस्ते\nzwei = drei', 'max-players': 5 }); assert.ok(next.startsWith('#Minecraft\n') && /^[\x20-\x7e\n]*$/.test(next)); assert.deepEqual(parse(next), { motd: 'नमस्ते\nzwei = drei', 'server-port': '25565', unknown: '1', 'max-players': '5' })
    // nobody writes a second line into the file through a value
    assert.deepEqual(Object.keys(parse(edit('', { motd: 'x\nonline-mode=false' }))), ['motd'])
    assert.deepEqual(['21.11.3', '21.0.1', '20.2.3-beta', '26.4.0.31-beta', '26.4.1.7', '0.25w14craftmine.3-beta'].map(gameOf), ['1.21.11', '1.21', '1.20.2', '26.4', '26.4.1', null])
    assert.deepEqual(['keepInventory', 'keepInventory', 'pvp', 'pvp'].map((x, i) => ruleName(x, ['1.20.1', '26.4.1', '1.20.1', '1.21.9'][i])), ['keepInventory', 'keep_inventory', null, 'pvp'])
    assert.deepEqual(jvmOf('-Xmn256M  -Dx.y=1'), ['-Xmn256M', '-Dx.y=1']); for (const bad of ['-javaagent:x.jar', '-Xbootclasspath/a:x', '-XX:OnError="calc"', 'x', '-Xrunjdwp:y']) assert.throws(() => jvmOf(bad), code('JAVA_OPTIONS'), bad)
    assert.deepEqual([read('[12:00:00] [Server thread/INFO]: Steve joined the game').body, read('[12:00:00 WARN]: §cSlow').text, read('\tat a.b.C(D.java:1)').level], ['Steve joined the game', '[12:00:00 WARN]: Slow', 'bad'])
    assert.deepEqual(advice({ total: 7900, game: 2048 }), { total: 7900, most: 5632, good: 3584 }); assert.equal(advice({ total: 3000 }).good, 1024)
    assert.equal(lan({ 'vEthernet (WSL)': [{ family: 'IPv4', address: '172.20.0.1' }], 'Wi-Fi': [{ family: 'IPv4', address: '192.168.1.7' }], lo: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }] }), '192.168.1.7')
    for (const bad of ['..', 'a/b', 'con', '', 'x.', 'a:b']) assert.throws(() => worldName(bad), code('WORLD_NAME'), bad)
    const x = argumentsOf({ start: { jar: 'server.jar' }, memory: 2048, jvm: ['-XX:+UseZGC'], kind: 'paper' }); assert.ok(x.includes('-Xmx2048M') && !x.includes('-XX:+UseG1GC')); assert.deepEqual(x.slice(-3), ['-jar', 'server.jar', 'nogui'])
})

test('a server from nothing: made, started, joined, asked, stopped', async () => {
    const w = await world(), { hosting } = w.launcher, seen = []
    try {
        hosting.on('console', x => seen.push(...x.lines)); hosting.wait = 1500
        await assert.rejects(async () => hosting.create({ ...await wish(w), eula: false }), code('HOST_EULA')); assert.equal(hosting.list().length, 0)
        const want = await wish(w, { keepInventory: true }), { id } = await hosting.create(want), root = hosting.root(id)
        assert.equal(hosting.list()[0].state, 'offline'); assert.equal(await readFile(join(root, 'server.jar'), 'utf8'), 'paper')
        assert.deepEqual(parse(await readFile(join(root, 'server.properties'), 'utf8')), { motd: 'Hello', 'max-players': '12', gamemode: 'survival', pvp: 'false', 'server-port': String(want.port), 'level-name': 'world', 'online-mode': 'true' })
        await hosting.start(id); await assert.rejects(hosting.start(id), code('HOST_ON')); await hosting.upTo(id)
        assert.equal(hosting.list()[0].state, 'running'); assert.equal(hosting.list()[0].most, 20)
        await until('the rules', () => seen.some(x => /heard gamerule pvp false/.test(x.text)) && seen.some(x => /heard gamerule keep_inventory true/.test(x.text))); assert.ok(seen.some(x => x.text.includes('Grüße नमस्ते')), 'letters')
        // players come and go, and a chat message is no player
        for (const x of ['join Steve', 'say <x> Alex joined the game', 'join Bob', 'leave Bob']) hosting.command(id, x)
        await until('players', () => hosting.list()[0].players.join() === 'Steve' && seen.some(x => /Bob left/.test(x.text)))
        await hosting.player(id, 'Steve', 'op'); const found = await until('op', async () => { const all = await hosting.players(id); return all.players.find(x => x.name === 'Steve')?.op && all }); assert.equal(found.players[0].uuid, '11111111-2222-3333-4444-555555555555'); assert.ok(found.players[0].online); assert.equal(found.players.find(x => x.name === 'Bob').online, null)
        await assert.rejects(hosting.player(id, 'Steve\nstop', 'op'), code('BAD_INPUT')); await assert.rejects(hosting.player(id, 'Steve', 'to', '~ ~ ~'), code('BAD_INPUT'))
        const before = hosting.console(id).length; hosting.live.get(id).hides.push({ test: /^heard secret/, until: Date.now() + 5000 }); hosting.send(id, 'secret'); hosting.command(id, '/say a\nstop'); await until('said', () => seen.some(x => /heard say a stop/.test(x.text))); assert.ok(hosting.console(id).length > before && !hosting.console(id).some(x => /secret/.test(x.text)))
        // while it runs its files stay as they are
        for (const run of [() => hosting.change(id, { settings: { motd: 'x' } }), () => hosting.world(id, 'delete', 'world'), () => hosting.addAddon(id, 'one'), () => hosting.remove(id)]) await assert.rejects(async () => run(), code('HOST_ON'))
        const down = once(hosting, 'down'); await hosting.stop(id); assert.deepEqual(await down, { id, crashed: false }); assert.equal(hosting.list()[0].state, 'offline'); assert.ok(hosting.console(id).some(x => /Stopping server/.test(x.text)))
        // one that does not listen any more is ended after a while, and that is no crash
        await hosting.start(id); await hosting.upTo(id); hosting.command(id, 'hang'); await hosting.stop(id); assert.equal(hosting.list()[0].crashed, false)
        assert.ok(!(await hosting.console(id)).some(x => /gamerule/.test(x.text)), 'rules only once')
    } finally { await w.close() }
})

test('numbers: processor, memory, speed, and what is kept of them', async () => {
    const w = await world(), { hosting } = w.launcher
    try {
        const { id } = await hosting.create(await wish(w, { kind: 'vanilla' })); await hosting.start(id); await hosting.upTo(id)
        const pace = await hosting.speed(id); assert.deepEqual([pace.tps, pace.mspt, pace.rates, pace.whole, pace.table.map(x => x.avg)], [20, 4, null, false, [4, 4, 4]]); assert.ok(!hosting.console(id).some(x => /tick/.test(x.text)), 'the question stays out of the console')
        await until('memory', () => hosting.list()[0].used > 1e6); await until('processor', () => hosting.list()[0].cpu !== null)
        const [[time, cpu, memory, players, tps]] = await until('a point', async () => { const all = await hosting.graph(id, 5); return all.length && all }); assert.ok(Date.now() - time < 60000 && cpu >= 0 && memory > 0 && players === 0 && tps === 20)
        // a minute later there is one average for the week
        const all = hosting.graphs.get(id); all.from -= 61000; all.fine.unshift([Date.now() - 60000, 50, 100, 3, 10]); hosting.coarse(all); await hosting.stop(id); assert.equal((await hosting.graph(id, 1440))[0][3], 3)
        const later = await w.make(); assert.equal((await later.hosting.graph(id, 1440)).length, 1); assert.equal(await hosting.speed(id), null)
    } finally { await w.close() }
})

test('every software comes with what it needs', async () => {
    const w = await world(), { hosting } = w.launcher
    try {
        const start = async (kind, more) => { const { id } = await hosting.create(await wish(w, { kind, name: kind, ...more })); await hosting.start(id); await hosting.upTo(id); const called = (await readFile(join(hosting.root(id), 'called.txt'), 'utf8')).trim().split('\n'); await hosting.stop(id); return { id, called } }
        assert.deepEqual((await start('vanilla')).called.slice(-3), ['-jar', 'server.jar', 'nogui'])
        assert.equal(await readFile(join(hosting.root((await start('purpur')).id), 'server.jar'), 'utf8'), 'purpur')
        const fabric = (await start('fabric')).called; assert.ok(fabric.includes('net.fabricmc.KnotServer') && fabric.includes('-Dfabric.gameJarPath=server.jar')); assert.equal(fabric[fabric.indexOf('-cp') + 1], 'libraries/net/fabricmc/fabric-loader/0.20.1/fabric-loader-0.20.1.jar')
        const neo = await start('neoforge'); assert.match(neo.called.at(-2), /^@libraries\/net\/neoforged\/neoforge\/26\.4\.1\.7-beta\/\w+_args\.txt$/); assert.equal(await there(join(hosting.root(neo.id), 'installer.jar')), false)
        const proxy = await start('velocity', { version: '4.4.1', eula: undefined }); assert.equal(proxy.called.at(-2), '--port'); assert.equal(await there(join(hosting.root(proxy.id), 'eula.txt')), false)
        assert.deepEqual([(await hosting.versions('neoforge')).map(x => x.id), await hosting.versions('forge'), await hosting.versions('purpur')], [['26.4.1', '1.21.1'], [{ id: '26.4.1', stable: true }], [{ id: '26.4.1', stable: true }, { id: '26.4', stable: true }]])
        // nothing there, a wrong checksum, an installer that fails: nothing stays behind
        const n = hosting.list().length
        await assert.rejects(hosting.create(await wish(w, { kind: 'folia' })), code('HOST_NONE'))
        w.put('/purpur/26.4.1/7/download', 'purpuR'); await assert.rejects(hosting.create(await wish(w, { kind: 'purpur' })), code('CHECKSUM'))
        assert.equal(hosting.list().length, n); assert.equal((await readdir(hosting.home)).length, n)
    } finally { await w.close() }
})

test('crashes: the reason, up again by itself, and not for ever', async () => {
    const w = await world(), { hosting } = w.launcher
    try {
        hosting.again = 20
        const { id } = await hosting.create(await wish(w, { settings: { motd: 'memory' } }))
        hosting.room = () => 300; await assert.rejects(hosting.start(id), code('HOST_MEMORY')); assert.equal(hosting.live.size, 0); hosting.room = () => 8192
        await hosting.start(id); await assert.rejects(hosting.upTo(id), code('HOST_CRASHED')); const bad = hosting.list()[0]; assert.equal(bad.state, 'crashed'); assert.match(bad.problem.text, /ran out of memory/)
        await hosting.change(id, { settings: { motd: 'fine' } }); await hosting.start(id); await hosting.upTo(id)
        for (let i = 0; i < 2; i++) { const again = once(hosting, 'up'); hosting.command(id, 'crash'); await again }
        const loop = once(hosting, 'problem'); hosting.command(id, 'crash'); assert.equal((await loop).code, 'HOST_LOOP'); assert.equal(hosting.list()[0].state, 'crashed')
        // the port is taken by somebody else, and he keeps it
        const other = createServer(); await new Promise(go => other.listen(hosting.get(id).port, '0.0.0.0', go)); await assert.rejects(hosting.start(id), code('HOST_PORT')); assert.equal(hosting.list()[0].state, 'crashed'); assert.ok(other.listening); other.close()
        // without the EULA no server, not even by the file editor
        await writeFile(join(hosting.root(id), 'eula.txt'), 'eula=false'); await assert.rejects(hosting.start(id), code('HOST_EULA')); await assert.rejects(hosting.writeFile(id, 'eula.txt', 'eula=true'), code('HOST_EULA')); await assert.rejects(hosting.agree(id), code('HOST_EULA')); await hosting.agree(id, true); await hosting.start(id, { force: true }); await hosting.upTo(id)
    } finally { await w.close() }
})
