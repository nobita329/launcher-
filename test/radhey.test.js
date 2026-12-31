/* What belongs to Radhey Host and to servers: addresses, who is online, joining, the panel, the website, modpacks and the Crash Doctor. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, stat, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { addressOf, ping, target, words } from '../src/core/servers.js'
import { News, plainText } from '../src/core/news.js'
import { commandLine } from '../src/core/launch.js'
import { examine } from '../src/core/doctor.js'
import { answer, once, sha, world } from './world.js'
import { machine, pack, panel as somePanel, server, status, website as someWebsite } from './radhey-host.js'

const code = expected => error => { assert.equal(error.code, expected); return true }

test('addresses of servers', () => {
    assert.deepEqual(addressOf(' play.example.com:25570 '), { address: 'play.example.com:25570', host: 'play.example.com', port: 25570 })
    assert.deepEqual(addressOf('[::1]:25565'), { address: '[::1]:25565', host: '::1', port: 25565 }); assert.equal(addressOf('10.0.0.4').port, null)
    for (const bad of ['', null, '--demo', '-x', 'a b', 'a.example:0', 'a.example:70000', 'http://a.example', 'a.example:1:2', 'a.example --demo', 'a\n--demo']) assert.throws(() => addressOf(bad), code('BAD_ADDRESS'), String(bad))
})
test('a name can point to another machine', async () => {
    const look = async name => { assert.equal(name, '_minecraft._tcp.play.example.com'); return [{ name: 'node.example.com', port: 25571 }] }
    assert.deepEqual(await target(addressOf('play.example.com'), look), { host: 'node.example.com', port: 25571 })
    assert.deepEqual(await target(addressOf('play.example.com:25580'), look), { host: 'play.example.com', port: 25580 })
    assert.deepEqual(await target(addressOf('play.example.com'), async () => { throw new Error('none') }), { host: 'play.example.com', port: 25565 })
})
test('who is online', async t => {
    const machineOf = async reply => { const one = await machine(reply); t.after(one.close); return one.address }
    const about = { version: { name: 'Paper 1.21.11', protocol: 774 }, players: { online: 3, max: 20 }, description: { text: '§aSample ', extra: [{ text: 'server' }, '\n  second   line'] }, favicon: 'data:image/png;base64,AAAA' }
    // in two pieces, as it comes over a slow line
    const at = await machineOf((line, data) => { assert.equal(data[1], 0); const all = status(JSON.stringify({ ...about, more: 'x'.repeat(400) })); line.write(all.subarray(0, 100)); setTimeout(() => line.write(all.subarray(100)), 20) })
    const { time, ...found } = await ping(at)
    assert.ok(time >= 1); assert.deepEqual(found, { online: true, text: 'Sample server\nsecond line', version: 'Paper 1.21.11', players: 3, most: 20, icon: 'data:image/png;base64,AAAA' })
    await assert.rejects(ping(await machineOf(line => line.end('HTTP/1.1 400 Bad Request\r\n\r\n'))), error => ['SERVER_DOWN', 'OFFLINE'].includes(error.code))
    await assert.rejects(ping(await machineOf(() => {}), { wait: 150 }), code('OFFLINE')); await assert.rejects(ping('127.0.0.1:9'), code('OFFLINE'))
    const bad = await machineOf(line => line.write(status(JSON.stringify({ ...about, favicon: 'https://example.com/x.png' })))); assert.equal((await ping(bad)).icon, null)
    assert.equal(words({ translate: 'x', extra: [[['a']]] }), 'xa')
})
test('saved servers', async t => {
    const w = await world(); t.after(w.close); const all = w.launcher.servers
    const one = await all.add({ name: 'Friends', address: 'play.example.com' }); await all.add({ name: '', address: 'b.example.com:1' })
    assert.deepEqual((await all.list()).map(x => [x.name, x.address]), [['Friends', 'play.example.com'], ['b.example.com:1', 'b.example.com:1']])
    await all.add({ name: 'New name', address: 'play.example.com' }); assert.equal((await all.list()).length, 2)
    await assert.rejects(all.add({ name: 'x', address: '--demo' }), code('BAD_ADDRESS')); await all.remove(one.id); assert.equal((await all.list()).length, 2)
    await writeFile(all.path, '[{"id":1,"name":"ok","address":"a.example"},{"id":2,"name":"bad","address":"--x"},null]'); assert.deepEqual((await all.list()).map(x => x.name), ['ok'])
})
test('joining: new versions and old ones', async t => {
    const base = { type: 'release', mainClass: 'M', libraries: [] }, more = { name: 'x', sys: { os: 'linux' }, account: { name: 'A', id: 'I', token: 'T' }, memory: 1024, classpath: ['c'], natives: 'n', gameDir: 'g', assetsDir: 's', libraries: 'l', assets: { id: 'a' }, launcher: { name: 'n', version: '1' }, server: { address: 'play.example.com', host: 'node.example.com', port: 25571 } }
    const quick = { ...base, arguments: { jvm: [], game: [{ rules: [{ action: 'allow', features: { is_quick_play_multiplayer: true } }], value: ['--quickPlayMultiplayer', '${quickPlayMultiplayer}'] }, { rules: [{ action: 'allow', features: { is_quick_play_singleplayer: true } }], value: ['--quickPlaySingleplayer', '${quickPlaySingleplayer}'] }] } }, old = { ...base, minecraftArguments: '--username ${auth_player_name}' }
    assert.deepEqual(commandLine({ version: quick, ...more }).slice(-3), ['M', '--quickPlayMultiplayer', 'play.example.com']); assert.equal(commandLine({ version: quick, ...more, server: undefined }).at(-1), 'M')
    // the same for a world of the player: new versions open it by its folder, an old one starts as always and the player chooses
    assert.deepEqual(commandLine({ version: quick, ...more, server: undefined, world: 'New World (1)' }).slice(-3), ['M', '--quickPlaySingleplayer', 'New World (1)']); assert.deepEqual(commandLine({ version: old, ...more, server: undefined, world: 'New World (1)' }).slice(-3), ['M', '--username', 'A'])
    assert.deepEqual(commandLine({ version: old, ...more }).slice(-6), ['--username', 'A', '--server', 'node.example.com', '--port', '25571'])
    const w = await world(); t.after(w.close); const x = w.launcher; await x.signIn('browser')
    const { id } = await x.create({ name: 'Join', version: '26.4.1' }), end = once(x, 'ended')
    await assert.rejects(async () => x.play(id, '--demo'), code('BAD_ADDRESS')); await x.play(id, '127.0.0.1:25999'); await end
    assert.match(await readFile(join(w.home, 'games', 'instances', id, 'minecraft', 'called.txt'), 'utf8'), /--server\n127\.0\.0\.1\n--port\n25999/)
})

test('the panel: servers, load, power', async t => {
    const w = await world(); t.after(w.close); const panel = w.launcher.panel
    await assert.rejects(panel.list(), code('OFFLINE'))
    w.host.panel = (path, { method = 'GET', body } = {}) => fetch(w.base + path, { method, body: body && JSON.stringify(body) })
    w.rules.push(answer('/api/client', 401, { errors: [{ detail: 'Unauthenticated.' }] })); await assert.rejects(panel.list(), code('PANEL_SIGN_IN')); w.rules.length = 0
    w.rules.push((url, body, r) => { if (url.pathname !== '/api/client') return false; const page = Number(url.searchParams.get('page')); r.end(JSON.stringify({ data: page === 1 ? [server('abcd0001'), server('../../x')] : [server('abcd0002', { status: 'suspended', is_suspended: true, egg_features: [], invocation: 'node index.js', limits: { memory: 0, disk: 0, cpu: 0 } })], meta: { pagination: { total_pages: 2 } } })); return true })
    const list = await panel.list()
    assert.deepEqual(list.map(x => [x.id, x.address, x.held, x.game, x.memory]), [['abcd0001', 'mc.example.com:25565', null, true, 4294967296], ['abcd0002', 'mc.example.com:25565', 'Suspended', false, 0]])
    w.put('/api/client/servers/abcd0001/resources', { attributes: { current_state: 'running', resources: { memory_bytes: 5, cpu_absolute: 12.5, disk_bytes: 7, uptime: 9 } } })
    assert.deepEqual(await panel.load('abcd0001'), { state: 'running', cpu: 12.5, memory: 5, disk: 7, up: 9 })
    w.rules.push(answer('/api/client/servers/abcd0001/power', 204, '')); assert.equal(await panel.power('abcd0001', 'restart'), true)
    const asked = w.asked.at(-1); assert.deepEqual([asked.method, JSON.parse(asked.body)], ['POST', { signal: 'restart' }])
    w.rules.length = 0; w.rules.push(answer('/api/client/servers/abcd0001/power', 409, { errors: [{ detail: 'This server is suspended.' }] }))
    await assert.rejects(panel.power('abcd0001', 'start'), error => { assert.equal(error.more, 'This server is suspended.'); return error.code === 'PANEL_REFUSED' })
    await assert.rejects(panel.power('abcd0001', 'kill'), code('BAD_INPUT')); await assert.rejects(panel.load('../account'), code('BAD_INPUT'))
    w.rules.length = 0; w.rules.push(answer('/api/client', 200, '<html>')); await assert.rejects(panel.list(), code('SERVER_DOWN'))
})
test('the panel: connecting with another account', async t => {
    const w = await world(), site = await somePanel({ address: '127.0.0.1:1', shop: () => 'https://shop.example' }), panel = w.launcher.panel; t.after(() => { site.close(); return w.close() })
    // a browser in small: keeps the cookies and sends the key, as sites.js does it
    const jar = new Map()
    w.host.panel = async (path, { method = 'GET', body, accept = 'application/json' } = {}) => {
        const answer = await fetch(site.base + path, { method, redirect: 'manual', body: body && JSON.stringify(body), headers: { accept, cookie: [...jar].map(x => x.join('=')).join('; '), ...jar.has('XSRF-TOKEN') && { 'x-xsrf-token': decodeURIComponent(jar.get('XSRF-TOKEN')) } } })
        for (const x of answer.headers.getSetCookie()) { const [, name, value] = /^([^=]+)=([^;]*)/.exec(x); jar.set(name, value) }
        return answer
    }
    // Google only when the panel can send its answer on to the launcher, and no drawing that is none
    const others = [{ id: 'discord', name: 'Discord', icon: null }, { id: 'paymenter', name: 'Radhey Host', icon: 'M5 8h14l1 13H4z' }]
    assert.deepEqual(await panel.ways(), [{ id: 'google', name: 'Google', icon: 'M1 1h2z' }, ...others]); site.ready.on = false; assert.deepEqual(await panel.ways(), others)
    const url = new URL(await panel.connect('paymenter')); assert.deepEqual([url.origin, url.pathname, url.searchParams.get('redirect_uri')], ['https://shop.example', '/oauth/authorize', `${site.base}/auth/social/paymenter/callback`]); assert.equal(jar.get('social_flow'), 'state-1')
    await assert.rejects(panel.connect('discord'), error => { assert.equal(error.more, 'This way to sign in is switched off.'); return error.code === 'PANEL_REFUSED' }); await assert.rejects(panel.connect('../../x'), code('BAD_INPUT'))
    await assert.rejects(panel.account(), code('PANEL_SIGN_IN')); jar.set('session', 'yes'); assert.deepEqual(await panel.account(), { name: 'sample-player', user: 'sample-player', links: [{ name: 'Radhey Host', account: 'Sample' }] })
    w.host.panel = async () => new Response('<html>another panel'); assert.deepEqual(await panel.ways(), []); w.host.panel = async () => { throw new Error('no line') }; await assert.rejects(panel.ways(), code('OFFLINE'))
})
test('Google: in the browser of the player, and back into the launcher', async t => {
    const google = 'https://google.example/', w = await world(), site = await somePanel({ address: '127.0.0.1:1' }), shop = await someWebsite(), x = w.launcher, jar = new Map(), done = []; t.after(() => { site.close(); shop.close(); return w.close() })
    Object.assign(x.config, { panel: site.base, website: shop.base }); x.addresses.google = google
    const keep = answer => { for (const y of answer.headers.getSetCookie()) { const [, name, value] = /^([^=]+)=([^;]*)/.exec(y); jar.set(name, value) } return answer }, cookies = () => [...jar].map(y => y.join('=')).join('; ')
    w.host.panel = async (path, { method = 'GET', body, accept = 'application/json' } = {}) => keep(await fetch(site.base + path, { method, redirect: 'manual', body: body && JSON.stringify(body), headers: { accept, cookie: cookies(), ...jar.has('XSRF-TOKEN') && { 'x-xsrf-token': decodeURIComponent(jar.get('XSRF-TOKEN')) } } }))
    w.host.sites = () => ({ leads: async (name, way) => { assert.equal(name, 'billing'); return keep(await fetch(shop.base + way, { redirect: 'manual' })).headers.get('location') }, finish: (...y) => { done.push(y); return true } })
    // the browser: it knows none of the cookies of the launcher
    const browser = (url, more) => { const at = new URL(url).searchParams, back = new URL(at.get('redirect_uri')); back.search = new URLSearchParams({ state: at.get('state'), ...more }); return fetch(back).then(async y => ({ status: y.status, at: y.url, text: await y.text() })) }
    const opened = async () => { const before = w.seen.opened.length; while (w.seen.opened.length === before) await new Promise(go => setTimeout(go, 5)); return w.seen.opened.at(-1) }

    for (const [name, base, way, more] of [['panel', site.base, '/auth/social/google/callback', false], ['billing', shop.base, '/oauth/google/callback', false], ['panel', site.base, '/auth/social/google/callback', true]]) {
        const asked = site.asked.length, end = x.google(name, more), url = await opened(), state = new URL(url).searchParams.get('state'), port = Number(/^L(\d+)\./.exec(state)[1])
        assert.ok(url.startsWith(google)); assert.equal(x.state().google, name)
        if (name === 'panel') assert.ok(site.asked.slice(asked).some(y => y.path === (more ? '/api/client/account/social/google' : '/auth/social/google') && JSON.parse(y.body).launcher === port))
        // somebody else's answer opens nothing
        const wrong = await fetch(`http://127.0.0.1:${port}/?code=evil&state=L${port}.${'b'.repeat(40)}`); assert.equal(wrong.status, 400); assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 404)
        const page = await browser(url, { code: 'code-g' }); assert.equal(page.status, 200); assert.match(page.text, /You can close this page/); assert.equal(new URL(page.at).port, String(port))
        assert.equal(await end, true); assert.equal(x.state().google, null); assert.deepEqual(done.pop(), [name, `${base}${way}?${new URLSearchParams({ code: 'code-g', state })}`, more])
        // the door is closed again, and the page of the launcher gets in with the cookie it has
        await assert.rejects(fetch(`http://127.0.0.1:${port}/`)); const inside = await fetch(`${base}${way}?${new URLSearchParams({ code: 'code-g', state })}`, { redirect: 'manual', headers: { cookie: cookies() } }); assert.ok(inside.headers.getSetCookie().some(y => /^(session|shop_in)=yes/.test(y)))
    }
    const refused = assert.rejects(x.google('panel'), code('GOOGLE_REFUSED')); assert.match((await browser(await opened(), { error: 'access_denied' })).text, /Not signed in/); await refused
    const stopped = assert.rejects(x.google('billing'), code('CANCELLED')); await opened(); x.cancelGoogle(); await stopped; assert.equal(x.state().google, null)
    // pressed twice: the second one counts
    const first = assert.rejects(x.google('panel'), code('CANCELLED')); await opened(); const second = x.google('panel'); await browser(await opened(), { code: 'code-g' }); await first; assert.equal(await second, true)
    // without the addition nothing is opened, because the answer would never arrive
    const before = w.seen.opened.length; site.ready.on = shop.ready.on = false
    for (const name of ['panel', 'billing']) await assert.rejects(x.google(name), error => { assert.equal(error.more.host, new URL(name === 'panel' ? site.base : shop.base).host); return error.code === 'GOOGLE_NOT_READY' })
    await assert.rejects(x.google('constructor'), code('BAD_INPUT')); assert.equal(w.seen.opened.length, before); assert.equal(x.state().google, null)
    // and no other place than Google is ever opened
    site.ready.on = true; x.addresses.google = undefined; await assert.rejects(x.google('panel'), code('GOOGLE_NOT_READY')); assert.equal(w.seen.opened.length, before)
})
test('the website: offer and articles', async t => {
    const w = await world(); t.after(w.close)
    const item = (title, link) => `<item><title>${title}</title><link>${link}</link><description>One &amp; two &#8377;60</description><category>Minecraft</category><pubDate>Sun, 27 Dec 2026 00:00:00 +0530</pubDate></item>`
    const bar = ends => `<p>x</p><aside class="of-bar" x-data="offerClock(${ends})"><p><b>New Year Offer:</b> <a href="${w.base}/minecraft">20% off <i>now</i></a></p><button x-on:click="copyText('NEWYEAR20')">NEWYEAR20</button></aside>`
    w.files.set('/blog/feed.xml', `<rss><channel><title>Blog</title>${item('First', `${w.base}/blog/first`)}${item('Elsewhere', 'https://elsewhere.example/x')}${item('<![CDATA[A < B]]>', `${w.base}/blog/b?x=1`)}</channel></rss>`)
    const ends = Date.now() + 1e7; w.files.set('/contact', bar(ends))
    const news = new News(w.base), found = await news.get()
    assert.deepEqual(found.offer, { title: 'New Year Offer', text: '20% off now', code: 'NEWYEAR20', ends, way: '/minecraft' })
    assert.deepEqual(found.articles.map(x => [x.title, x.way, x.text]), [['First', '/blog/first', 'One & two ₹60'], ['A < B', '/blog/b?x=1', 'One & two ₹60']])
    const before = w.asked.length; await news.get(); assert.equal(w.asked.length, before)
    assert.equal(new News(w.base).offer(bar(Date.now() - 1e12 + 1e11)), null); assert.equal(new News(w.base).offer('<html>nothing'), null)
    assert.deepEqual(await new News('http://127.0.0.1:9').get(), { articles: [], offer: null, offline: true }); assert.equal(plainText('&lt;b&gt; &unknown; &#0;'), '<b> &unknown;')
})

test('a modpack becomes an instance', async t => {
    const w = await world(); t.after(w.close); const x = w.launcher
    pack(w, 'good'); w.put('/mods/version_files', { [sha('mod one', 'sha512')]: { project_id: 'one', name: 'x', version_number: '1.0' } })
    const { id } = await x.addPack('good'), folder = join(w.home, 'games', 'instances', id)
    const one = x.state().instances[0]; assert.deepEqual([one.id, one.name, one.version, one.loader.version, x.state().settings.current], [id, 'Sample pack', '26.4.1', '0.20.1', id])
    assert.deepEqual(await readdir(join(folder, 'minecraft', 'mods')), ['one.jar']); assert.equal(await readFile(join(folder, 'minecraft', 'config', 'a.txt'), 'utf8'), 'client'); assert.equal(await readFile(join(folder, 'minecraft', 'options.txt'), 'utf8'), 'fov:1')
    assert.deepEqual((await x.listMods(id)).map(y => [y.title, y.version]), [['Mod one', '1.0']]); assert.deepEqual(await readdir(join(w.home, 'games', 'packs')), [])
})
test('a bad modpack leaves nothing behind', async t => {
    const w = await world(); t.after(w.close); const x = w.launcher
    const bad = { path: '../../../out.txt', hashes: { sha1: 'x', sha512: sha('x', 'sha512') }, downloads: [`${w.base}/cdn/x`], fileSize: 1 }
    pack(w, 'climbs', { files: [bad] }); await assert.rejects(x.addPack('climbs'), code('BAD_INPUT'))
    pack(w, 'elsewhere', { files: [{ ...bad, path: 'mods/x.jar', downloads: ['https://elsewhere.example/x.jar'] }] }); await assert.rejects(x.addPack('elsewhere'), code('PACK_BROKEN'))
    pack(w, 'zipclimbs', {}, { 'overrides/../../../../out.txt': 'x' }); await assert.rejects(x.addPack('zipclimbs'), code('BAD_INPUT'))
    pack(w, 'forge', { dependencies: { minecraft: '26.4.1', forge: '1' } }); await assert.rejects(x.addPack('forge'), code('PACK_NONE'))
    pack(w, 'broken', { formatVersion: 2 }); await assert.rejects(x.addPack('broken'), code('PACK_BROKEN')); await assert.rejects(x.addPack('none'), code('PACK_NONE')); await assert.rejects(x.addPack('../x'), code('BAD_INPUT'))
    assert.deepEqual(x.state().instances, []); assert.deepEqual(await readdir(join(w.home, 'games', 'instances')), []); assert.equal(x.state().job, null); await assert.rejects(stat(join(w.home, 'out.txt')))
})

test('Crash Doctor: what the logs say', () => {
    const mods = [{ file: 'sodium-extra-0.5.jar', title: 'Sodium Extra', on: true }, { file: 'oldmod-1.jar', on: true }], ask = (text, more) => examine(text, { memory: 4096, mods, ...more })
    const [need] = ask("[main/ERROR]: Incompatible mods found!\n\t - Mod 'Sodium Extra' (sodium-extra) 0.5.4 requires any version of sodium, which is missing!\nmore")
    assert.deepEqual([need.sure, need.title, need.action], ['sure', 'sodium is missing', { kind: 'find', words: 'sodium' }]); assert.match(need.line, /^- Mod 'Sodium Extra'/)
    assert.deepEqual(ask("Mod 'Sodium Extra' (sodium-extra) 0.5.4 requires version 1.21.5 of 'Minecraft' (minecraft), but only the wrong version is present: 26.4.1!")[0].action, { kind: 'off', file: 'sodium-extra-0.5.jar', name: 'Sodium Extra' })
    assert.equal(ask("Mod 'Sodium Extra' (sodium-extra) 0.5.4 requires version 0.6 or later of mod 'Sodium' (sodium), but only the wrong version is present: 0.5!")[0].title, 'Sodium has the wrong version')
    assert.equal(ask('java.lang.OutOfMemoryError: Java heap space')[0].action.kind, 'memory'); assert.equal(ask('Error: Could not reserve enough space for object heap')[0].action.kind, 'memory')
    // the words of a real Java 25 that got options it cannot start with
    for (const [said, title] of [["Unrecognized VM option 'NoSuchOption'", 'One of the Java options does not work'], ['Error occurred during initialization of VM\nMultiple garbage collectors selected', 'One of the Java options does not work'], ['Error occurred during initialization of VM\nJava heap too large (max supported heap size is 16384G)', 'The computer has less free memory than the game asked for'], ['Error occurred during initialization of VM\nSomething else', 'Java could not start with these settings']]) { const all = ask(said); assert.equal(all.length, 1); assert.equal(all[0].title, title) }
    assert.equal(ask('Error occurred during initialization of VM\r\nSomething else\r\n')[0].line, 'Something else')
    assert.deepEqual(ask('Mixin apply for mod oldmod failed oldmod.mixins.json:A from mod oldmod -> net.minecraft.x')[0].action, { kind: 'off', file: 'oldmod-1.jar', name: 'oldmod-1.jar' })
    assert.match(ask('# Problematic frame:\n# C  [nvoglv64.dll+0x9e0a30]')[0].text, /nvoglv64/); assert.match(ask('GLFW error 65542: WGL: The driver does not appear to support OpenGL')[0].title, /OpenGL/)
    assert.deepEqual(ask('nothing here'), []); assert.equal(ask('nothing here', { newestMod: mods[1] })[0].sure, 'maybe')
    const slow = performance.now(); ask(`${"Mod 'a' (a) 1 requires ".repeat(20000)}\n${'x'.repeat(500000)}`); assert.ok(performance.now() - slow < 3000)
})
test('Crash Doctor: reads only what belongs to the last start', async t => {
    const w = await world(); t.after(w.close); const x = w.launcher; await x.signIn('browser')
    const { id } = await x.create({ name: 'crash', version: '26.4.1' }); assert.deepEqual(await x.doctor(id), { read: false, found: [] })
    const end = once(x, 'ended'); await x.play(id); await end
    const reports = join(w.home, 'games', 'instances', id, 'minecraft', 'crash-reports'); await mkdir(reports, { recursive: true })
    const old = join(reports, 'crash-old.txt'); await writeFile(old, 'java.lang.OutOfMemoryError'); await utimes(old, new Date(2020, 1), new Date(2020, 1))
    assert.deepEqual(await x.doctor(id), { read: true, found: [] })
    await writeFile(join(reports, 'crash-new.txt'), 'java.lang.OutOfMemoryError: Java heap space'); assert.equal((await x.doctor(id)).found[0].title, 'The game ran out of memory')
})
test('no sign-in at the start: everything but the game works without an account', async t => {
    const w = await world(); t.after(w.close); const x = w.launcher
    assert.equal(x.state().account, null); await x.set({ look: 'light' }); assert.ok(!('later' in x.state().settings))
    const { id } = await x.create({ name: 'Later', version: '26.4.1' }); await assert.rejects(x.play(id), code('NOT_SIGNED_IN')); await assert.rejects(x.play(id, 'play.example.com'), code('NOT_SIGNED_IN'))
    await x.signIn('browser'); assert.ok(x.state().account); let told = 0; x.on('state', () => { told++ }); await x.signOut(); assert.equal(x.state().account, null); assert.ok(told, 'the screens hear of it'); assert.equal(x.state().settings.look, 'light')
})
