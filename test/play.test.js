import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { ending, java, other as noJava } from './java.js'
import { download } from '../src/core/download.js'
import { CALLS } from '../src/core/launcher.js'
import { answer, once, sha, world } from './world.js'

const code = expected => error => { assert.equal(error.code, expected); return true }
const ready = async (t, change, wish = {}) => {
    const w = await world(change); t.after(w.close)
    await w.launcher.signIn('browser')
    const { id } = await w.launcher.create({ name: 'Survival', version: '26.4.1', loader: null, ...wish })
    return { w, id, x: w.launcher, game: join(w.home, 'games', 'instances', id, 'minecraft') }
}

test('downloads everything, checks it and starts the game', async t => {
    const { w, id, x, game } = await ready(t)
    assert.equal(x.state().instances[0].ready, false)
    const phases = new Set(); x.on('state', s => s.job && phases.add(s.job.phase))
    const end = once(x, 'ended')
    await x.play(id)
    assert.deepEqual(await end, { id, crashed: false })
    assert.deepEqual([...phases], ['check', 'java', 'game', 'assets', 'start'])
    const called = (await readFile(join(game, 'called.txt'), 'utf8')).trim().split('\n')
    const root = join(w.home, 'games')
    assert.deepEqual(called, ['-XX:+UseZGC', `-Xmx${x.settings.memory}M`, `-Djava.library.path=${join(root, 'instances', id, 'natives')}/java`, '-cp', [join(root, 'libraries', 'a', 'b', '1', 'b-1.jar'), join(root, 'versions', '26.4.1', '26.4.1.jar')].join(delimiter),
        `-Dlog4j.configurationFile=${join(root, 'assets', 'log_configs', 'log.xml')}`, 'net.minecraft.client.main.Main', '--username', 'Tester', '--uuid', '0'.repeat(32), '--accessToken', w.key])
    assert.ok((await stat(join(root, 'instances', id, 'natives', 'java'))).isDirectory())
    const one = x.state().instances[0]
    assert.equal(one.ready, true); assert.ok(one.played); assert.equal(one.crashed, false)
    // a second time nothing is downloaded again
    const before = w.asked.length, later = once(x, 'ended'); await x.play(id); await later
    assert.deepEqual(w.asked.slice(before).filter(q => /jar|assets|bin/.test(q.path)), [])
})
test('a world of the player opens straight, and only one of the same instance', async t => {
    const { id, x, game } = await ready(t), at = join(game, 'saves', 'New World (1)'), called = async () => (await readFile(join(game, 'called.txt'), 'utf8')).trim().split('\n')
    const run = async (...more) => { const end = once(x, 'ended'); await CALLS.play(x, id, ...more); assert.deepEqual(await end, { id, crashed: false }); return called() }
    await mkdir(at, { recursive: true }); await writeFile(join(at, 'level.dat'), 'x')
    // before the download nobody knows whether this version can do it
    const { straight, worlds: [{ token }] } = await x.worldsOf(id); assert.equal(straight, null)
    assert.deepEqual((await run(null, token)).slice(-2), ['--quickPlaySingleplayer', 'New World (1)']); assert.equal((await x.worldsOf(id)).straight, true)
    assert.ok(!(await run()).some(line => line.startsWith('--quickPlay')))
    const other = await x.create({ name: 'Other', version: '26.4.1' })
    for (const [who, what] of [[other.id, token], [id, 'made up'], [id, '../../x']]) await assert.rejects(async () => CALLS.play(x, who, null, what), code('BAD_INPUT'))
})
test('Java options of an instance reach the game, one that is not allowed is refused, and they are kept', async t => {
    const { w, id, x, game } = await ready(t)
    await assert.rejects(x.change(id, { jvm: '-javaagent:evil.jar' }), code('JAVA_OPTIONS')); assert.deepEqual(x.instances.get(id).jvm, [])
    await x.change(id, { jvm: ' -XX:+UseG1GC   -Dx.y=1 ' })
    const end = once(x, 'ended'); await x.play(id); assert.deepEqual(await end, { id, crashed: false })
    // the usual -XX:+UseZGC is gone: Java does not start with two of them
    assert.deepEqual((await readFile(join(game, 'called.txt'), 'utf8')).split('\n').slice(0, 3), [`-Xmx${x.settings.memory}M`, '-XX:+UseG1GC', '-Dx.y=1'])
    assert.deepEqual((await w.make()).instances.get(id).jvm, ['-XX:+UseG1GC', '-Dx.y=1'])
    await x.change(id, { jvm: '' }); assert.deepEqual(x.instances.get(id).jvm, [])
})
test('Java from the installer: used without a download, a damaged file of it is not', async t => {
    const { w, x, id } = await ready(t), packed = join(w.home, 'packed'), names = ending ? ['java.exe', 'javaw.exe'] : ['java'], fetched = () => w.asked.filter(q => q.path === '/java/bin/java').length
    const file = { type: 'file', executable: true, downloads: { raw: { url: `${w.base}/java/bin/java`, sha1: sha(java), size: Buffer.byteLength(java) } } }
    const put = async data => { await mkdir(join(packed, 'java-test', 'bin'), { recursive: true }); for (const name of names) await writeFile(join(packed, 'java-test', 'bin', name), data, { mode: 0o755 }) }
    await writeFile(join(packed, 'nothing.json'), 'x').catch(() => {}); await put(java)
    await writeFile(join(packed, 'java-test.json'), JSON.stringify({ name: '25.0.5', files: Object.fromEntries(names.map(name => [`bin/${name}`, file])) }))
    const fresh = root => new x.java.constructor(root, x.system, x.addresses.java, packed), about = { id: '26.4.1', javaVersion: { component: 'java-test', majorVersion: 25 } }
    x.java = fresh(x.folder)
    const end = once(x, 'ended'); await x.play(id); assert.deepEqual(await end, { id, crashed: false }); assert.equal(fetched(), 0)
    // without internet, in a folder that has seen no Java yet
    const alone = fresh(join(w.home, 'alone')); alone.address = 'http://127.0.0.1:9/j'
    assert.ok((await stat(await alone.ready(about, {}))).isFile()); assert.equal(fetched(), 0)
    await put('broken'); const other = fresh(join(w.home, 'other')), path = await other.ready(about, {})
    assert.equal(sha(await readFile(path)), sha(java)); assert.equal(fetched(), names.length)
})
test('Fabric comes with its own main class and library', async t => {
    const { x, id, game } = await ready(t, {}, { loader: { kind: 'fabric', version: '0.20.1' } })
    const end = once(x, 'ended'); await x.play(id); await end
    const called = await readFile(join(game, 'called.txt'), 'utf8')
    assert.match(called, /net\.fabricmc\.Knot/); assert.match(called, /fabric-loader-0\.20\.1\.jar/); assert.match(called, /-DFabricMcEmu=x/)
})
test('a damaged file: once is fetched again, always is a problem and stays off the disk', async t => {
    const { w, x, id } = await ready(t)
    const jar = join(w.home, 'games', 'versions', '26.4.1', '26.4.1.jar')
    w.rules.push(answer('/client.jar', 200, 'the gamE'))
    await assert.rejects(x.play(id), code('CHECKSUM'))
    await assert.rejects(stat(jar)); assert.equal(w.asked.filter(q => q.path === '/client.jar').length, 3); assert.equal(x.state().instances[0].ready, false)
    w.rules.length = 0; w.rules.push(answer('/client.jar', 200, 'the gamE', 1))
    const end = once(x, 'ended'); await x.play(id); await end
    assert.equal(sha(await readFile(jar)), sha('the game'))
})
test('a line that breaks: the download waits and goes on, and gives up when it stays away', async t => {
    const { w, x, id } = await ready(t), cut = (path, times) => (url, body, r) => { if (url.pathname !== path || times-- <= 0) return false; r.socket.destroy(); return true }
    // more often than the three tries of a single file
    w.rules.push(cut('/client.jar', 4)); let waited = false; x.on('progress', now => { waited ||= !!now.waiting })
    const end = once(x, 'ended'); await x.play(id); assert.deepEqual(await end, { id, crashed: false }); assert.equal(waited, true); assert.equal(w.asked.filter(q => q.path === '/client.jar').length, 5)
    w.rules.length = 0; w.rules.push(cut('/client.jar', Infinity)); const item = (path, name) => ({ url: w.base + path, path: join(w.home, 'cut', name) }), from = Date.now()
    await assert.rejects(download([item('/log.xml', 'a'), item('/client.jar', 'b')], { root: w.home, patience: 300 }), code('OFFLINE')); assert.ok(Date.now() - from < 10000)
    assert.deepEqual((await readdir(join(w.home, 'cut'))).filter(y => y !== 'a'), [])
    // the player can cancel while it waits
    const stop = new AbortController(), late = download([item('/log.xml', 'c'), item('/client.jar', 'd')], { root: w.home, signal: stop.signal, progress: now => { if (now.waiting) stop.abort() } }); await assert.rejects(late, code('CANCELLED'))
})
test('a file that was cut off goes on where it stopped, and from its beginning where that is not possible', async t => {
    const { w } = await ready(t), big = Buffer.alloc(300000, 'radhey'), about = w.put('/big.bin', big), at = name => join(w.home, 'parts', name), asked = () => w.asked.filter(q => q.path === '/big.bin').map(q => q.headers.range ?? 'all')
    // half of it, then the line breaks. `go` says how the place answers to the rest
    const half = go => { let n = 0; w.asked.length = 0; w.rules.length = 0; w.rules.push((url, body, r, q) => {
        if (url.pathname !== '/big.bin') return false
        if (n++ === 0) { r.writeHead(200, { 'content-length': big.length }); r.write(big.subarray(0, 100000)); setTimeout(() => r.socket.destroy(), 150); return true }
        return go(r, Number(/^bytes=(\d+)-$/.exec(q.headers.range ?? '')?.[1] ?? 0)) }) }
    const rest = (r, from) => { r.writeHead(206, { 'content-range': `bytes ${from}-${big.length - 1}/${big.length}` }); r.end(big.subarray(from)); return true }
    let most = 0; half(rest); await download([{ ...about, path: at('a') }], { root: w.home, progress: now => { most = Math.max(most, now.done) } })
    assert.deepEqual(asked(), ['all', 'bytes=100000-']); assert.equal(sha(await readFile(at('a'))), about.sha1); assert.equal(most, big.length)
    // a place that always sends the whole file, one that refuses, and one that sends something wrong
    half(() => false); await download([{ ...about, path: at('b') }], { root: w.home }); assert.deepEqual(asked(), ['all', 'bytes=100000-']); assert.equal(sha(await readFile(at('b'))), about.sha1)
    let no = true; half((r, from) => { if (from && no) { no = false; r.statusCode = 416; r.end(); return true } return false }); await download([{ ...about, path: at('c') }], { root: w.home }); assert.deepEqual(asked(), ['all', 'bytes=100000-', 'all']); assert.equal(sha(await readFile(at('c'))), about.sha1)
    let wrong = true; half((r, from) => { if (from && wrong) { wrong = false; r.writeHead(206, { 'content-range': `bytes ${from}-${big.length - 1}/${big.length}` }); r.end(Buffer.alloc(big.length - from, 'x')); return true } return false }); await download([{ ...about, path: at('d') }], { root: w.home }); assert.deepEqual(asked(), ['all', 'bytes=100000-', 'all']); assert.equal(sha(await readFile(at('d'))), about.sha1)
    assert.deepEqual((await readdir(join(w.home, 'parts'))).sort(), ['a', 'b', 'c', 'd'])
})
test('the game can be downloaded before anybody signs in, playing needs the account', async t => {
    const { x, id } = await ready(t); await x.signOut(); assert.equal(x.state().instances[0].ready, false)
    assert.equal(await x.repair(id), true); assert.equal(x.state().instances[0].ready, true); await assert.rejects(x.play(id), code('NOT_SIGNED_IN'))
})
test('"Check all files" finds a file of the right size with wrong content', async t => {
    const { w, x, id } = await ready(t)
    await x.repair(id)
    const jar = join(w.home, 'games', 'libraries', 'a', 'b', '1', 'b-1.jar')
    await writeFile(jar, 'librarY')
    await x.repair(id)
    assert.equal(await readFile(jar, 'utf8'), 'library')
})
test('crash, too little memory, and stop by the player', async t => {
    for (const [name, crashed, expected] of [['crash', true, 'GAME_CRASHED'], ['little', true, 'GAME_KILLED']]) {
        const { w, x, id } = await ready(t, {}, { name })
        const end = once(x, 'ended'); await x.play(id)
        assert.equal((await end).crashed, crashed); assert.equal(w.seen.problems.at(-1).code, expected); assert.equal(x.state().instances[0].crashed, true)
    }
    const { w, x, id } = await ready(t, {}, { name: 'long' })
    await x.play(id)
    assert.deepEqual(x.state().running, [id])
    await assert.rejects(async () => x.play(id), code('RUNNING')); await assert.rejects(x.remove(id), code('RUNNING'))
    const end = once(x, 'ended'); x.stop(id)
    assert.equal((await end).crashed, false); assert.equal(w.seen.problems.length, 0); assert.deepEqual(x.state().running, [])
})
test('cancel stops the download and leaves no half files', async t => {
    const { w, x, id } = await ready(t)
    let hang; const reached = new Promise(go => { hang = go })
    w.rules.push((url, body, r) => { if (url.pathname !== '/client.jar') return false; r.write('the'); hang(); return true })
    // several are on their way at the same moment, and every one has to be gone when the launcher says that it has stopped
    for (const path of w.files.keys()) if (path.startsWith('/lib/') || path.startsWith('/assets/')) w.rules.push((url, body, r) => { if (url.pathname !== path) return false; r.write('x'); return true })
    const play = assert.rejects(x.play(id), code('CANCELLED'))
    await reached; await new Promise(go => setTimeout(go, 20)); await assert.rejects(async () => x.repair(id), code('BUSY')); x.cancel(); await play
    assert.equal(x.state().job, null)
    assert.deepEqual((await readdir(w.home, { recursive: true })).filter(x => x.endsWith('.part')), [])
})
test('without internet: a new version cannot come, a complete one still starts', async t => {
    const { w, x, id, game } = await ready(t)
    const end = once(x, 'ended'); await x.play(id); await end
    const off = { manifest: 'http://127.0.0.1:9/a', fabric: 'http://127.0.0.1:9/b', assets: 'http://127.0.0.1:9/c' }
    x.addresses = { ...x.addresses, versions: off, java: 'http://127.0.0.1:9/j', auth: { microsoft: 'http://127.0.0.1:9/m' } }
    await x.use(x.folder); x.account.expires = 0; x.account.token = null
    await writeFile(join(game, 'called.txt'), '')
    const again = once(x, 'ended'); await x.play(id); await again
    assert.match(await readFile(join(game, 'called.txt'), 'utf8'), /--username\nTester/); assert.equal(x.state().account.offline, true)
    const other = await x.create({ name: 'Other', version: '1.21.11' })
    await assert.rejects(x.play(other.id), code('OFFLINE'))
})
test('not signed in, version that is gone, own Java', async t => {
    const { w, x, id } = await ready(t)
    const old = await x.create({ name: 'Old', version: '0.0.1' })
    await assert.rejects(x.play(old.id), code('VERSION_GONE'))
    x.settings.java = join(w.home, 'nothing'); await assert.rejects(x.play(id), code('JAVA_MISSING'))
    x.settings.java = noJava; await assert.rejects(x.play(id), code('JAVA_OWN_BROKEN'))
    const small = join(w.home, `java8${ending}`); await writeFile(small, java, { mode: 0o755 })
    x.settings.java = small; await assert.rejects(x.play(id), error => { assert.deepEqual(error.more, { version: '26.4.1', need: 25, has: 8 }); return error.code === 'JAVA_OLD' })
    await x.signOut(); await assert.rejects(x.play(id), code('NOT_SIGNED_IN'))
})

test('online and offline change by themselves', async t => {
    const change = {}, { w, x, id, game } = await ready(t, change)
    const sound = x.addresses.auth, off = { microsoft: 'http://127.0.0.1:9/m' }
    const end = once(x, 'ended'); await x.play(id); await end
    // the cable is out: known at once, without a question to a server
    change.online = false; const before = w.asked.length
    await x.look(); assert.equal(x.state().account.offline, true); assert.equal(w.asked.length, before)
    // the network is there, but Microsoft cannot be reached
    change.online = true; x.addresses.auth = off
    assert.equal(await x.look(), false); assert.equal(x.state().account.offline, true)
    // and back again: nobody pressed anything
    x.addresses.auth = sound
    assert.equal(await x.look(), true); assert.equal(x.state().account.offline, false); assert.equal(w.seen.problems.length, 0)
    // servers that are down are no reason not to play alone
    x.account.expires = 0; w.rules.push(answer('/mc/authentication/login_with_xbox', 503, ''))
    const again = once(x, 'ended'); await x.play(id); await again
    assert.match(await readFile(join(game, 'called.txt'), 'utf8'), /--username\nTester/); assert.equal(x.state().account.offline, true)
    // but a purchase that was taken back is
    w.rules.length = 0; w.rules.push(answer('/mc/entitlements/mcstore', 200, { items: [] }))
    await x.look(); assert.equal(x.state().account, null); assert.equal(w.seen.problems.at(-1).code, 'NOT_OWNED')
})

test('a game that fails at once is noticed every time, and the last state is the one that is kept', async t => {
    const { w, x, id } = await ready(t, {}, { name: 'crash' })
    for (let i = 0; i < 25; i++) { const end = once(x, 'ended'); await x.play(id); await end; assert.deepEqual(x.state().running, []) }
    await x.change(id, { name: 'crash' })
    assert.equal((await w.make()).state().instances[0].crashed, true)
})
