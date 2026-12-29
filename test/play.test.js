import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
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
    assert.deepEqual(called, ['-XX:+UseZGC', `-Xmx${x.settings.memory}M`, `-Djava.library.path=${root}/instances/${id}/natives/java`, '-cp', `${root}/libraries/a/b/1/b-1.jar:${root}/versions/26.4.1/26.4.1.jar`,
        `-Dlog4j.configurationFile=${root}/assets/log_configs/log.xml`, 'net.minecraft.client.main.Main', '--username', 'Tester', '--uuid', '0'.repeat(32), '--accessToken', w.key])
    assert.ok((await stat(join(root, 'instances', id, 'natives', 'java'))).isDirectory())
    const one = x.state().instances[0]
    assert.equal(one.ready, true); assert.ok(one.played); assert.equal(one.crashed, false)
    // a second time nothing is downloaded again
    const before = w.asked.length, later = once(x, 'ended'); await x.play(id); await later
    assert.deepEqual(w.asked.slice(before).filter(q => /jar|assets|bin/.test(q.path)), [])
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
    const play = assert.rejects(x.play(id), code('CANCELLED'))
    await reached; await new Promise(go => setTimeout(go, 20)); await assert.rejects(async () => x.repair(id), code('BUSY')); x.cancel(); await play
    assert.equal(x.state().job, null)
    const { execSync } = await import('node:child_process')
    assert.equal(execSync(`find ${w.home} -name '*.part'`).toString(), '')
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
    x.settings.java = '/bin/ls'; await assert.rejects(x.play(id), code('JAVA_OWN_BROKEN'))
    const small = join(w.home, 'java8'); await writeFile(small, '#!/bin/sh\necho \'java version "1.8.0_51"\' >&2\n', { mode: 0o755 })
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
