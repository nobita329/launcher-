/* Opens every screen with sample data in a browser and takes pictures of it, dark and light. `node tools/pictures.mjs [folder] [names…]` */
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname } from 'node:path'
import { problem } from '../src/core/errors.js'
import { fileURLToPath } from 'node:url'
import { region } from './region.mjs'

const [out = 'work/pictures', ...only] = process.argv.slice(2)
const root = fileURLToPath(new URL('../src/ui/', import.meta.url))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.woff2': 'font/woff2' }
const regions = new Map(), sample = async name => { if (!regions.has(name)) { const [, x, z] = name.split('.').map(Number); regions.set(name, region(x, z, x || z ? 17 : 32).then(all => all.toString('base64'))) } return regions.get(name) }
const server = createServer(async (q, r) => { try { const f = q.url.startsWith('/addons/') ? root + '..' + q.url : root + q.url.slice(1); const data = await readFile(f); r.setHeader('content-type', types[extname(f)] ?? 'application/octet-stream'); r.end(data) } catch { r.statusCode = 404; r.end() } })
await new Promise(go => server.listen(0, '127.0.0.1', go))
const job = { kind: 'play', instance: 'plain-newest-02', phase: 'assets', done: 412e6, total: 968e6, speed: 11.4e6 }
const mod = (id, title, author, text, downloads) => ({ id, title, author, text, downloads })
const found = { total: 40, mods: [mod('a', 'Sample mod one', 'sample author', 'What the author wrote about the mod stands here, at most two lines of it.', 1200), mod('b', 'Sample mod two', 'another author', 'A second description, a little longer than the first one, so that it is clear what happens when the text does not fit into the row any more and has to end after two lines of it, because there is no more room.', 860), mod('c', 'Sample mod three', 'sample author', 'Short.', 25)] }
const installed = [{ file: 'sample-one.jar', project: 'a', title: 'Sample mod one', version: '1.4.0', text: 'What the author wrote about the mod stands here.', on: true, size: 1.2e6 }, { file: 'sample-three.jar', project: 'c', title: 'Sample mod three', version: '0.9', text: 'Short.', on: false, size: 3e5 }, { file: 'my-own-mod.jar', on: true, size: 88e3 }]
const press = name => p => p.getByRole('button', { name, exact: true }).first().click()
const menu = name => p => p.locator('.side').getByRole('button', { name, exact: true }).click()
const tab = name => p => p.locator('.tabs').getByRole('tab', { name, exact: true }).click()
const hosting = name => async p => { await menu('Hosting')(p); await tab(name)(p) }
const host = name => async p => { await hosting('My servers')(p); await press('Manage Friends SMP')(p); if (name) await tab(name)(p) }
const kit = (name, more) => async p => { await host('Add-ons')(p); if (name) await p.locator(`[data-key="kit-${name}"]`).click(); await p.waitForTimeout(150); await more?.(p) }
const create = (way, steps = 0) => async p => { await menu('Hosting')(p); await press('Create server')(p); await p.getByRole('button', { name: 'Use the recommended settings' }).waitFor(); if (way) await p.getByRole('radio', { name: way }).check({ force: true }); for (let i = 0; i < steps; i++) { await press('Next')(p); await p.waitForTimeout(60) } }
const toPlay = p => p.locator('.hero .btn-main').click()
const SCREENS = {
    account: { state: { account: null }, run: p => p.locator('[data-key=me]').click() }, 'account-out': { state: { account: null }, fail: { panelAccount: problem('PANEL_SIGN_IN') }, run: p => p.locator('[data-key=me]').click() },
    'sign-in': { state: { account: null }, run: toPlay },
    'sign-in-browser': { state: { account: null, signIn: { step: 'browser' } }, run: toPlay },
    'sign-in-code': { state: { account: null, signIn: { step: 'code', code: 'ABCD-EFGH', address: 'https://www.microsoft.com/link' } }, run: toPlay },
    'sign-in-refused': { state: { account: null }, fail: { signIn: problem('NOT_OWNED') }, run: async p => { await toPlay(p); await press('Sign in with Microsoft')(p) } },
    'sign-in-not-ready': { state: { account: null }, fail: { signIn: problem('NO_CLIENT_ID') }, run: async p => { await toPlay(p); await press('Sign in with Microsoft')(p) } },
    'google-panel': { run: async p => { await hosting('My servers')(p); await p.evaluate(() => window.__show({ state: { google: 'panel' } })) } }, 'google-not-ready': { fail: { panelConnect: problem('GOOGLE_NOT_READY', { host: 'dash.radheyhost.in' }), panelServers: problem('PANEL_SIGN_IN') }, run: async p => { await hosting('My servers')(p); await press('Continue with Google')(p) } },
    home: {}, 'home-menu': { run: press('Choose another instance') },
    'home-download': { state: { job } },
    'home-waiting': { state: { job: { ...job, speed: 0, waiting: true } } },
    'home-running': { state: { running: ['survival-7f3a'] } },
    'home-offline': { fail: { play: problem('OFFLINE') }, run: p => p.locator('.hero .btn-main').click() },
    'home-disk-full': { fail: { play: problem('DISK_FULL', { need: 1.4e9, free: 3.1e8 }) }, run: p => p.locator('.hero .btn-main').click() },
    'home-first': { state: { instances: [] } },
    instances: { run: menu('Instances') },
    'instances-download': { state: { job }, run: menu('Instances') },
    'new-instance': { run: async p => { await menu('Instances')(p); await press('New instance')(p); await p.waitForTimeout(200) } },
    instance: { run: async p => { await menu('Instances')(p); await p.locator('.open').first().click() } }, 'instance-java': { fail: { change: problem('JAVA_OPTIONS') }, run: async p => { await menu('Instances')(p); await p.locator('.open').first().click(); await p.locator('summary', { hasText: 'Java options' }).click(); await p.getByLabel('Options', { exact: true }).fill('-javaagent:x'); await press('Save changes')(p) } },
    'mods-find': { found, mods: installed, run: async p => { await menu('Mods')(p); await p.getByRole('tab', { name: 'Find mods' }).click() } },
    'mods-installed': { mods: installed, run: async p => { await menu('Mods')(p); await p.getByRole('tab', { name: 'Installed' }).click() } },
    'mods-no-loader': { state: { settings: { current: 'old-world-11' } }, run: menu('Mods') },
    settings: { run: menu('Settings') },
    'home-guest': { state: { account: null } }, 'settings-guest': { state: { account: null }, run: menu('Settings') }, 'skins-guest': { state: { account: null }, run: menu('Skins') },
    hosting: { run: menu('Hosting') }, 'hosting-mine': { run: hosting('My servers') }, 'hosting-plans': { run: hosting('Cloud plans') }, 'hosting-friends': { run: hosting('Friends') }, 'hosting-backups': { run: hosting('Backups') }, 'hosting-settings': { run: hosting('Settings') },
    'hosting-signed-out': { fail: { panelServers: problem('PANEL_SIGN_IN') }, run: hosting('My servers') },
    'hosting-join': { run: async p => { await hosting('My servers')(p); await p.locator('.server:not(.local)').getByRole('button', { name: 'Join' }).first().click() } },
    'hosting-ask': { run: async p => { await hosting('My servers')(p); await p.locator('.server.local').getByRole('button', { name: 'Join' }).first().click() } },
    'hosting-add': { run: async p => { await hosting('Friends')(p); await press('Add a server')(p) } },
    create: { run: create() }, 'create-save': { run: create('My single player world') }, 'create-pack': { run: create('A modpack') }, 'create-software': { run: create(null, 1) }, 'create-about': { run: create(null, 2) }, 'create-world': { run: create(null, 3) }, 'create-power': { run: create(null, 4) }, 'create-check': { run: create(null, 5) },
    'create-going': { state: { job: { kind: 'host', server: 'x', name: 'My server', phase: 'server', done: 41e6, total: 64e6, speed: 8e6 } }, run: async p => { await create(null, 5)(p); await p.locator('#eula').check(); await p.evaluate(() => { window.__calls ??= {}; window.__wait = true }); await press('Create and start')(p) } },
    host: { run: host() }, 'host-console': { run: host('Console') }, 'host-players': { run: host('Players') }, 'host-worlds': { run: host('Worlds') }, 'host-plugins': { run: host('Plugins') }, 'host-files': { run: host('Files') }, 'host-backups': { run: host('Backups') }, 'host-schedule': { run: host('Schedule') }, 'host-network': { run: host('Network') }, 'host-settings': { run: host('Settings') },
    'host-menu': { run: async p => { await host()(p); await press('More')(p) } },
    'host-file': { run: async p => { await host('Files')(p); await p.getByRole('button', { name: /server.properties/ }).first().click() } },
    'kit': { run: kit() }, 'kit-lag': { run: kit('Lag Analyzer') }, 'kit-crash': { run: kit('Crash Doctor') }, 'kit-config': { run: kit('Server Config') }, 'kit-rules': { run: kit('Game Rules') }, 'kit-packs': { run: kit('Data Packs') }, 'kit-start': { run: kit('Startup') }, 'kit-versions': { run: kit('Versions') }, 'kit-activity': { run: kit('Activity') },
    'kit-dns': { run: kit('DNS Records', async p => { await p.getByLabel('Your name').fill('play.example.com'); await press('Check')(p) }) }, 'kit-map': { run: kit('World Map', async p => { await p.waitForFunction(() => document.querySelector('.map-busy')?.hidden, null, { timeout: 60000 }); await p.locator('.map').hover({ position: { x: 300, y: 200 } }) }) },
    'kit-player': { run: async p => { await host('Players')(p); await press('Details of SamplePlayer')(p); await p.waitForTimeout(150); await p.locator('.item:not(.empty)').nth(3).hover() } }, 'kit-find': { found, run: async p => { await host('Plugins')(p); await p.getByRole('tab', { name: 'Find plugins' }).click() } }, 'kit-news': { run: async p => { await host('Plugins')(p); await p.getByRole('tab', { name: /^Installed/ }).click(); await press('Look for updates')(p) } },
    'file-menu': { run: async p => { await host('Files')(p); await press('More for server.properties')(p) } }, 'file-old': { run: async p => { await host('Files')(p); await press('More for server.properties')(p); await p.getByRole('menuitem', { name: 'Earlier versions' }).click(); await p.locator('.dialog .pick').first().click() } },
    import: { run: async p => { await host('Add-ons')(p); await p.locator('[data-key="kit-Importer"]').click() } }, 'import-files': { run: async p => { await host('Add-ons')(p); await p.locator('[data-key="kit-Importer"]').click(); if (await p.getByLabel('SFTP address').count()) { await p.getByLabel('SFTP address').fill('sftp://node.example.com:2022'); await press('Connect')(p) } } },
    cloud: { run: async p => { await hosting('My servers')(p); await press('Manage Survival server')(p) } },
    skins: { run: menu('Skins') }, 'mods-sets': { mods: installed, run: async p => { await menu('Mods')(p); await p.getByRole('tab', { name: 'One-click sets' }).click() } },
    worlds: { run: async p => { await menu('Instances')(p); await p.locator('.open').first().click(); await p.getByRole('button', { name: /^Worlds/ }).click() } },
    panel: { run: menu('Panel') }, billing: { run: menu('Billing') },
    packs: { run: menu('Modpacks') },
    search: { run: async p => { await p.keyboard.press('Control+k'); await p.keyboard.type('server') } },
    doctor: { run: async p => { await menu('Instances')(p); await p.locator('.open').first().click(); await p.getByRole('button', { name: /Crash Doctor/ }).click() } },
}
await mkdir(out, { recursive: true })
// the Chrome of the computer will do when Playwright has no browser of its own
const b = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }))
let bad = 0
const names = Object.keys(SCREENS).filter(name => !only.length || only.includes(name))
/* One page for each look and size. It is loaded once and gets other sample data for every picture */
const walk = async (look, w, hh) => {
    const p = await b.newPage({ viewport: { width: w, height: hh }, colorScheme: look, reducedMotion: 'reduce' })
    p.setDefaultTimeout(8000)
    let name = 'start'
    const say = text => { bad++; console.log(name, look, w, text) }
    p.on('pageerror', e => say(e.message)); p.on('console', m => m.type() === 'error' && !m.location().url.endsWith('favicon.ico') && say(m.text()))
    await p.addInitScript(x => { window.__look = x }, look)
    await p.exposeFunction('__region', sample)
    for (const one of ['mock-kit.js', 'mock.js']) await p.addInitScript({ path: fileURLToPath(new URL(one, import.meta.url)) })
    await p.goto(`http://127.0.0.1:${server.address().port}/index.html`, { timeout: 40000 })
    await p.waitForSelector('.app,.gate')
    for (name of names) try {
        const { run, ...data } = SCREENS[name]
        await p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(x => x.close()); document.querySelector('.menu')?.remove(); document.querySelector('.toasts')?.replaceChildren(); window.__show(); document.querySelector('[data-key=menu-settings]').click(); document.querySelector('[data-key=menu-home]').click() })
        await p.evaluate(x => window.__show(x), data)
        await run?.(p)
        await p.waitForTimeout(250)
        const wide = await p.evaluate(() => [...document.querySelectorAll('body *')].filter(x => { const r = x.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1) && !x.closest('.gate-pic,.stage,.head-pic,.tile,.ways,.log-cut') }).slice(0, 3).map(x => x.className || x.tagName))
        if (wide.length) say(`too wide: ${wide}`)
        await p.screenshot({ path: `${out}/${name}-${look}${w === 940 ? '-small' : ''}.png` })
    } catch (error) { say(error.message.split('\n')[0]) }
    await p.close()
}
await Promise.all(['dark', 'light'].flatMap(look => [[1180, 760], [940, 620]].map(([w, hh]) => walk(look, w, hh))))
await b.close(); server.closeAllConnections(); server.close()
console.log(bad ? `${bad} problems` : 'no problems')
