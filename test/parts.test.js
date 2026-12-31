import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { problem, plain, LauncherError } from '../src/core/errors.js'
import { inside } from '../src/core/files.js'
import { download } from '../src/core/download.js'
import { commandLine } from '../src/core/launch.js'
import { major, platforms } from '../src/core/java.js'
import { allowed, system, Versions } from '../src/core/versions.js'
import { world } from './world.js'

const windows = { os: 'windows', arch: 'x86_64', version: '10.0.26100' }
test('rules of Mojang', () => {
    assert.equal(allowed(undefined, windows), true)
    assert.equal(allowed([{ action: 'allow' }, { action: 'disallow', os: { name: 'osx' } }], windows), true)
    assert.equal(allowed([{ action: 'allow', os: { name: 'osx' } }], windows), false)
    assert.equal(allowed([{ action: 'allow', os: { arch: 'x86' } }], windows), false)
    assert.equal(allowed([{ action: 'allow', os: { name: 'windows', versionRange: { min: '10.0.17134' } } }], windows), true)
    assert.equal(allowed([{ action: 'allow', os: { name: 'windows', versionRange: { max: '10.0.17134' } } }], windows), false)
    assert.equal(allowed([{ action: 'allow', features: { is_demo_user: true } }], windows), false)
    assert.deepEqual(platforms(system('win32', 'arm64', '10')), ['windows-arm64', 'windows-x64'])
})
test('Java versions', () => { assert.equal(major('java version "1.8.0_51"'), 8); assert.equal(major('openjdk version "25.0.5" 2026-10-20'), 25); assert.equal(major('nothing'), null) })
test('no path leaves its folder', () => {
    assert.equal(inside('/a', 'b/c'), resolve('/a/b/c'))
    for (const bad of ['../x', '/etc/passwd', 'b/../../x', '..', '', 'a\0b']) assert.throws(() => inside('/a', bad), { code: 'BAD_INPUT' })
})
test('old versions: command line and class path with native code', () => {
    const v = new Versions('/r', windows)
    const version = { type: 'old', mainClass: 'M', minecraftArguments: '--username ${auth_player_name} --session ${auth_session} --assetsDir ${game_assets}', downloads: { client: { url: 'https://x/c.jar', sha1: 'c', size: 1 } },
        libraries: [{ name: 'o:l:1', natives: { windows: 'natives-windows-${arch}' }, extract: { exclude: ['META-INF/'] }, downloads: { classifiers: { 'natives-windows-64': { path: 'o/l/1/l-1-n.jar', url: 'https://x/n.jar', sha1: 'n', size: 1 } } } }] }
    const files = v.files(version, '1.6.4')
    assert.deepEqual(files.classpath, [resolve('/r/versions/1.6.4/1.6.4.jar')]); assert.deepEqual(files.natives, [{ path: resolve('/r/libraries/o/l/1/l-1-n.jar'), exclude: ['META-INF/'] }])
    const args = commandLine({ version, name: '1.6.4', sys: windows, account: { name: 'A', id: 'I', token: 'T' }, memory: 2048, classpath: files.classpath, natives: '/n', gameDir: '/g', assetsDir: '/s', libraries: '/l', assets: { id: 'legacy', legacyDir: '/v' }, launcher: { name: 'n', version: '1' } })
    assert.deepEqual(args.slice(-10), ['-Djava.library.path=/n', '-cp', resolve('/r/versions/1.6.4/1.6.4.jar'), 'M', '--username', 'A', '--session', 'token:T:I', '--assetsDir', '/v']); assert.ok(args.includes('-Xmx2048M'))
})
test('words for problems', () => {
    assert.match(problem('DISK_FULL', { need: 2e9, free: 5e8 }).text, /2\.0 GB.*0\.5 GB/)
    assert.equal(plain(Object.assign(new Error('x'), { code: 'ENOSPC' })).code, 'DISK_FULL'); assert.equal(plain(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })).code, 'OFFLINE')
    assert.equal(plain(Object.assign(new Error('x'), { code: 'EPERM' })).code, 'NO_ACCESS'); assert.equal(plain(new LauncherError('SERVER_DOWN', 'x answered 500')).detail, 'x answered 500')
})
test('addresses without encryption are refused, a server that fails is asked three times', async t => {
    const root = await mkdtemp(join(tmpdir(), 'dl-')); t.after(() => rm(root, { recursive: true }))
    await assert.rejects(download([{ url: 'http://example.com/x', path: join(root, 'x') }], { root }), { code: 'BAD_INPUT' })
    const w = await world(); t.after(w.close)
    let n = 0; w.rules.push((url, body, r) => { if (url.pathname !== '/bad') return false; n++; r.statusCode = 503; r.end(); return true })
    await assert.rejects(download([{ url: `${w.base}/bad`, path: join(root, 'x') }], { root }), { code: 'SERVER_DOWN' }); assert.equal(n, 3)
    await assert.rejects(download([{ url: `${w.base}/none`, path: join(root, 'x') }], { root }), { code: 'SERVER_DOWN' }); assert.deepEqual(await readdir(root), [])
})
test('instances: names, changes, folders, bin', async t => {
    const w = await world(); t.after(w.close); const x = w.launcher
    const { id } = await x.create({ name: '  Mera "SMP" / 2 ', version: '26.4.1' })
    assert.match(id, /^mera-smp-2-[0-9a-f]{6}$/)
    const hindi = await x.create({ name: 'मेरी दुनिया', version: '26.4.1' }); assert.match(hindi.id, /^instance-/)
    await x.change(id, { name: 'Neu', memory: 3072 }); assert.equal(x.instances.get(id).memory, 3072); await x.change(id, { memory: null }); assert.equal(x.instances.get(id).memory, null)
    for (const bad of [{ name: '', version: '26.4.1' }, { name: 'x', version: '../../x' }, { name: 'x' }]) await assert.rejects(x.create(bad), { code: 'BAD_INPUT' })
    await assert.rejects(async () => x.openFolder('../..'), { code: 'BAD_INPUT' })
    await writeFile(join(w.home, 'games', 'instances', id, 'instance.json'), '{broken')
    const again = await w.make(); assert.deepEqual(again.state().instances.map(o => o.id), [hindi.id])
    await x.remove(id); assert.deepEqual(x.state().instances.map(o => o.id), [hindi.id])
})
test('mods: with what they need, off, on, away', async t => {
    const w = await world(); t.after(w.close); const x = w.launcher
    const plainOne = await x.create({ name: 'plain', version: '26.4.1' }); await assert.rejects(async () => x.listMods(plainOne.id), { code: 'BAD_INPUT' })
    const { id } = await x.create({ name: 'mods', version: '26.4.1', loader: { kind: 'fabric', version: '0.20.1' } })
    const found = await x.findMods(id, 'one', 0); assert.equal(found.mods[0].icon, null); assert.equal(found.mods[0].id, 'one')
    assert.deepEqual(await x.addMod(id, 'one'), ['Mod one', 'The API'])
    let list = await x.listMods(id); assert.deepEqual(list.map(m => [m.file, m.on, m.title]), [['one.jar', true, 'Mod one'], ['api.jar', true, 'The API']])
    await x.turnMod(id, 'one.jar', false); list = await x.listMods(id); assert.equal(list.find(m => m.file === 'one.jar').on, false)
    await x.removeMod(id, 'one.jar'); assert.deepEqual((await x.listMods(id)).map(m => m.file), ['api.jar'])
    assert.deepEqual(await x.addMod(id, 'one'), ['Mod one'])
    await assert.rejects(x.addMod(id, 'unknown'), { code: 'MOD_NONE' }); await assert.rejects(async () => x.removeMod(id, '../../x.jar'), { code: 'BAD_INPUT' })
    w.files.set('/cdn/alone.jar', 'changed on the way'); await assert.rejects(x.addMod(id, 'alone'), { code: 'CHECKSUM' }); assert.equal((await x.listMods(id)).length, 2)
})
