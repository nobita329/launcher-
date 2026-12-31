/* What stands around the game: skins, ready-made sets, the worlds of an instance and the prices of the website. */
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { News } from '../src/core/news.js'
import { isSkin } from '../src/core/skins.js'
import { GAME_SETS, serverSets } from '../src/ui/sets.js'
import { code, save, there } from './hosting.js'
import { website as someWebsite } from './radhey-host.js'
import { spawn } from 'node:child_process'
import { windows } from './java.js'
import { answer, once, world } from './world.js'

/* As much of a picture as the launcher looks at */
const picture = (w, h) => { const x = Buffer.alloc(60); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(x); x.writeUInt32BE(13, 8); x.write('IHDR', 12); x.writeUInt32BE(w, 16); x.writeUInt32BE(h, 20); return x }

test('skins: a shelf, and the official way to wear one', async () => {
    const picks = {}, w = await world({ picks }), x = w.launcher
    try {
        assert.deepEqual([picture(64, 64), picture(64, 32), picture(128, 128), Buffer.from('<svg>')].map(isSkin), [true, true, false, false])
        assert.equal(await x.addSkin(false), false)
        picks.skin = join(w.home, 'bad.png'); await writeFile(picks.skin, picture(32, 32)); await assert.rejects(x.addSkin(false), code('SKIN_BAD')); assert.deepEqual(await x.skins.list(), [])
        picks.skin = join(w.home, 'Blue coat.png'); await writeFile(picks.skin, picture(64, 64)); assert.equal(await x.addSkin(false), true)
        const [one] = await x.skins.list(); assert.deepEqual([one.name, one.slim, one.picture.slice(0, 22)], ['Blue coat', false, 'data:image/png;base64,'])
        await x.skins.change(one.id, true); assert.equal((await x.skins.list())[0].slim, true)
        // only the account decides what is worn
        await assert.rejects(x.dress(key => x.skins.wear(key, one.id)), error => !!error.code); await x.signIn('browser')
        const texture = 'http://textures.minecraft.net/texture/def'
        w.put('/mc/minecraft/profile/skins', { skins: [{ state: 'INACTIVE', url: 'x' }, { state: 'ACTIVE', variant: 'SLIM', url: texture }], capes: [{ id: 'cape-1', state: 'ACTIVE', alias: 'Migrator', url: 'https://elsewhere.example/x' }] })
        assert.deepEqual(await x.dress(key => x.skins.wear(key, one.id)), { skin: texture.replace('http:', 'https:'), slim: true, capes: [{ id: 'cape-1', name: 'Migrator', on: true, picture: null }] })
        const sent = w.asked.findLast(q => q.path === '/mc/minecraft/profile/skins'); assert.equal(sent.method, 'POST'); assert.equal(sent.headers.authorization, `Bearer ${w.key}`); assert.match(sent.headers['content-type'], /^multipart\/form-data/); assert.match(sent.body, /name="variant"\r\n\r\nslim\r\n/)
        assert.match(x.state().account.skin, /def$/)
        await assert.rejects(x.skins.cape(w.key, '../x'), code('BAD_INPUT')); w.rules.push(answer('/mc/minecraft/profile/capes/active', 401, {})); await assert.rejects(x.skins.cape(w.key, null), code('SIGN_IN_AGAIN'))
        await assert.rejects(x.skins.remove('../../x'), code('BAD_INPUT')); await x.skins.remove(one.id); assert.deepEqual(await x.skins.list(), []); assert.deepEqual(await readdir(join(w.home, 'home', 'skins')), ['skins.json'])
    } finally { await w.close() }
})

test('ready-made sets: what there is comes, what is missing is named', async () => {
    const w = await world(), x = w.launcher
    try {
        const { id } = await x.create({ name: 'Survival', version: '26.4.1', loader: { version: '0.20.1' } })
        assert.deepEqual(await x.addMods(id, ['one', 'not-there', 'alone']), { added: ['Mod one', 'The API', 'Alone'], left: ['not-there'] })
        const list = await x.mods.list(x.instances.folder(id)); assert.deepEqual(list.map(m => [m.file, m.slug]), [['alone.jar', 'the-alone'], ['one.jar', 'the-one'], ['api.jar', 'the-api']])
        // a second time nothing changes, and nothing at all is a problem
        assert.deepEqual((await x.addMods(id, ['one'])).left, []); assert.equal((await x.mods.list(x.instances.folder(id))).length, 3)
        await assert.rejects(x.addMods(id, ['not-there']), code('MOD_NONE')); await assert.rejects(x.addMods(id, []), code('BAD_INPUT')); await assert.rejects(x.addMods(id, ['../x']), code('BAD_INPUT'))
        for (const set of [...GAME_SETS, ...serverSets({ addons: 'plugins' }), ...serverSets({ addons: 'mods' }), ...serverSets({ proxy: true })]) assert.ok(set.title && set.text && set.mods.length && set.mods.length <= 20 && set.mods.every(m => /^[\w-]{1,64}$/.test(m)), set.id)
        const plain = await x.create({ name: 'Plain', version: '26.4.1', loader: null }); await assert.rejects(async () => x.addMods(plain.id, ['one']), error => !!error.code)
    } finally { await w.close() }
})

test('worlds of an instance: a backup, and back next to the old one', async () => {
    const w = await world(), x = w.launcher
    try {
        const { id } = await x.create({ name: 'Survival', version: '26.4.1', loader: null }), saves = join(x.instances.game(id), 'saves'), folder = join(saves, 'New World')
        assert.deepEqual(await x.worldsOf(id), { straight: null, worlds: [], backups: [] })
        await mkdir(folder, { recursive: true }); await save(folder, 'My valley')
        const [one] = (await x.worldsOf(id)).worlds; assert.deepEqual([one.name, one.version, one.path], ['My valley', '26.4.1', undefined])
        await x.backupWorld(id, one.token); const [kept] = (await x.worldsOf(id)).backups; assert.match(kept.file, /^New World \d{4}-\d\d-\d\d \d\d-\d\d-\d\d\.zip$/)
        await writeFile(join(folder, 'region', 'r.0.0.mca'), 'built over')
        const name = await x.bringWorld(id, kept.file); assert.equal(name, 'New World restored')
        assert.equal(await readFile(join(saves, name, 'region', 'r.0.0.mca'), 'utf8'), 'chunks'); assert.equal(await readFile(join(folder, 'region', 'r.0.0.mca'), 'utf8'), 'built over'); assert.equal(await there(join(saves, name, 'session.lock')), false)
        await assert.rejects(async () => x.bringWorld(id, '../../x.zip'), code('BAD_INPUT')); await assert.rejects(async () => x.backupWorld(id, 'nothing'), error => !!error.code)
    } finally { await w.close() }
})

test('the plans with their prices, or none at all', async () => {
    const site = await someWebsite()
    try {
        const news = new News(site.base), want = [{ name: 'Budget', processor: 'Intel', plans: [{ name: 'Wood', text: 'A small world', memory: 2, price: '₹120', period: '/month', way: '/products/minecraft-budget/budget-wood' }] }]
        assert.deepEqual(await news.plans(), want); const n = site.asked.length; await news.plans(); assert.equal(site.asked.length, n)
        for (const page of ['', '<script type="application/json" id="radhey-data">{</script>', '<script type="application/json" id="radhey-data">{"lines":null}</script>']) assert.deepEqual(news.tariffs(page), [])
        await assert.rejects(new News('http://127.0.0.1:9').plans())
    } finally { site.close() }
})
test('a world that is open in the game is not copied', { skip: !windows }, async t => {
    const w = await world(); t.after(w.close); const x = w.launcher, { id } = await x.create({ name: 'Worlds', version: '26.4.1' }), at = join(x.instances.game(id), 'saves', 'Mine'), lock = join(at, 'session.lock'); await mkdir(at, { recursive: true }); await writeFile(join(at, 'level.dat'), 'x'); await writeFile(lock, 'x')
    // the same lock as the one of the game, held by another program
    const holder = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${lock.replaceAll("'", "''")}', 'Open', 'ReadWrite', 'ReadWrite'); $f.Lock(0, 1); 'held'; [Console]::In.ReadLine() | Out-Null; $f.Close()`], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }), over = once(holder, 'exit')
    try { await once(holder.stdout, 'data'); const [{ token }] = (await x.worldsOf(id)).worlds; await assert.rejects(x.backupWorld(id, token), code('WORLD_OPEN')); await assert.rejects(x.hosting.create({ name: 'S', kind: 'paper', version: '26.4.1', memory: 1024, eula: true, port: await x.hosting.port(24500), from: { kind: 'save', token } }), code('WORLD_OPEN')) }
    finally { holder.stdin.end('\n'); await over }
    const [{ token }] = (await x.worldsOf(id)).worlds; assert.equal(await x.backupWorld(id, token), true)
})
