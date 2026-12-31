/* The real app on a real (or virtual) screen, against the stand-in servers of world.js and radhey-host.js. Pictures land in the
   folder OUT. On Windows: npm run test:app. In the test container: tools/box/run.sh app node test/app.mjs
   Two parts that do not need each other: "host" is everything of Radhey Host, "game" is everything of Minecraft. Without a
   word both run, one after the other. */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron } from 'playwright'
import { answer, world } from './world.js'
import { google as someGoogle, machine, pack, panel as somePanel, status, website as someWebsite } from './radhey-host.js'
import { windows } from './java.js'
import { region } from '../tools/region.mjs'
import { nbt, writeNbt } from '../src/addons/lib/nbt.js'
import { parse } from '../src/core/properties.js'
import { fileURLToPath } from 'node:url'

// without the \ at the end: before a quote Windows would read it as part of the text
const root = resolve(fileURLToPath(new URL('..', import.meta.url))), out = process.env.OUT ?? (windows ? join(root, 'work', 'app') : '/out')
await mkdir(out, { recursive: true })
const began = Date.now()
const game = await machine(line => line.end(status(JSON.stringify({ version: { name: 'Paper 26.4.1', protocol: 1 }, players: { online: 3, max: 20 }, description: 'Sample server' }))))
const w = await world(), google = await someGoogle(), website = await someWebsite({ google: () => google.base }), panel = await somePanel({ address: game.address, shop: () => website.base, google: () => google.base })
const parts = process.argv[2] ? [process.argv[2]] : ['host', 'game']
let home, data, folder
const addresses = clientId => JSON.stringify({ ...w.launcher.addresses, google: `${google.base}/`, config: { clientId, panel: panel.base, website: website.base }, room: 8192 })
let n = 0, app, p, part
/* The whole window as it stands on the screen, with the page of the panel in it; Playwright alone sees only our own screens */
const shot = async name => {
    await p.waitForTimeout(350)
    const path = join(out, `${part}-${String(++n).padStart(2, '0')}-${name}.png`)
    const whole = await app.evaluate(async ({ desktopCapturer, BrowserWindow }) => { const window = BrowserWindow.getAllWindows().at(-1), [width, height] = window.getSize(), all = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width, height } }); return all.find(x => x.id === window.getMediaSourceId())?.thumbnail.toPNG().toString('base64') }).catch(() => null)
    if (whole) await writeFile(path, Buffer.from(whole, 'base64')); else await p.screenshot({ path })
}
const said = []
const open = async clientId => {
    home = await mkdtemp(join(tmpdir(), 'app-')); data = join(home, 'data'); folder = join(data, windows ? 'RadheyLauncher' : 'radhey-launcher'); await mkdir(data, { recursive: true })
    // without colorScheme Playwright makes every page light
    app = await _electron.launch({ colorScheme: null, args: [root, '--no-sandbox', '--disable-features=CalculateNativeWinOcclusion', `--user-data-dir=${join(home, 'profile')}`], env: { ...process.env, [windows ? 'LOCALAPPDATA' : 'XDG_DATA_HOME']: data, LAUNCHER_TEST: addresses(clientId) } })
    // instead of the browser of the player: the same way back. And whoever works on this computer keeps the keyboard
    await app.evaluate(({ shell, BrowserWindow }) => { shell.openExternal = async url => { globalThis.opened = url }; BrowserWindow.prototype.focus = () => {}; BrowserWindow.prototype.show = BrowserWindow.prototype.showInactive })
    p = await app.firstWindow(); p.setDefaultTimeout(8000)
    // a click of somebody who works here goes through to the window below; the ones of the test do not come from the mouse
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(x => x.setIgnoreMouseEvents(true)))
    p.on('pageerror', e => said.push(e.message)); p.on('console', m => m.type() === 'error' && !m.location().url.includes('textures.minecraft.net') && said.push(m.text()))
    await p.waitForSelector('.app,.gate', { timeout: 30000 })
}
const press = (name, where = p) => where.getByRole('button', { name, exact: true }).first().click()
const menu = name => press(name, p.locator('.side'))
const tab = name => p.locator('.tabs').getByRole('tab', { name, exact: true }).click()
const hosting = async name => { await menu('Hosting'); await tab(name) }
const see = text => p.getByText(text, { exact: false }).first().waitFor({ timeout: 12000 })
const until = async (what, run) => { for (let i = 0; i < 160; i++) { const found = await run(); if (found) return found; await p.waitForTimeout(50) } throw new Error(`Waited for: ${what}`) }
const leaves = () => until('the browser opens', () => app.evaluate(() => { const x = globalThis.opened; globalThis.opened = null; return x }))
const browser = async more => {
    const at = new URL(await leaves()).searchParams, back = new URL(at.get('redirect_uri')); back.search = new URLSearchParams({ state: at.get('state'), ...more })
    return (await fetch(back)).text()
}
/* Runs something in the page of the panel or the website, which is no page of ours */
const inPage = (base, code) => app.evaluate(({ webContents }, [start, text]) => { const one = webContents.getAllWebContents().find(x => x.getURL().startsWith(start)); return one ? one.executeJavaScript(text, true) : null }, [base, code])
const title = (base, text) => until(`the page "${text}"`, async () => await inPage(base, 'document.title').catch(() => null) === text)
/* Is it on the screen, and exactly where our own page left room for it? */
const place = async base => {
    const views = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.filter(x => x.webContents).map(x => ({ url: x.webContents.getURL(), on: x.getVisible(), at: x.getBounds() })))
    const one = views.find(x => x.url.startsWith(base))
    return one?.on ? one.at : null
}
const make = async (name, fabric) => { await press('New instance'); const box = p.locator('dialog'); await box.getByLabel('Name').fill(name); await p.waitForFunction(() => !document.querySelector('#version').disabled); if (fabric) { await p.waitForFunction(() => !document.querySelector('input[value=fabric]').disabled); await p.locator('input[value=fabric]').check({ force: true }) } }
const one = name => p.locator('.unit', { hasText: name })
const close = async () => { await app.close().catch(() => {}); await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {}) }
const done = []
// SKIP=server|hosting leaves out the steps with these words
const skip = process.env.SKIP && new RegExp(process.env.SKIP, 'i')
const step = async (name, run) => { if (skip?.test(name)) return console.log('left out', name); try { await run(); done.push(name); console.log('ok  ', `${((Date.now() - began) / 1000).toFixed(0)}s`.padStart(5), name) } catch (error) { console.log('FAIL', name, error.message.split('\n').slice(0, 6).join(' | ')); process.exitCode = 1; await shot(`fail-${name.replace(/\W+/g, '-')}`).catch(() => {}); await p?.keyboard.press('Escape').catch(() => {}) } }

const PARTS = {
    host: async () => {
        await step('the launcher opens without any sign-in, and offers only the panel and billing', async () => {
            await open(''); assert.equal(await p.locator('.gate').count(), 0); await see('Make your first instance'); await see('20% off every plan'); await see('A first article'); await shot('guest-home')
            assert.equal(await p.locator('.me').innerText().then(x => x.replace(/\s+/g, ' ')), 'Sign in Panel and Billing')
            await p.locator('.me').click(); await see('Connect your panel'); await p.getByRole('button', { name: 'Continue with Radhey Host' }).waitFor(); await shot('account-out'); assert.equal(await p.getByText('Microsoft').count(), 0); await press('Sign in to billing'); await title(website.base, 'Your billing')
            await menu('Settings'); await see('Not connected'); assert.equal(await p.getByRole('heading', { name: 'Minecraft account' }).count(), 0)
        })
        await step('only Play asks for Microsoft, and says that it is not ready', async () => {
            await menu('Play'); await make('first'); await press('Create'); await see('Not downloaded yet'); await p.locator('.hero .btn-main').click(); await see('With the Microsoft account'); assert.equal(await p.locator('.gate input').count(), 0); await press('Sign in with Microsoft'); await see('The sign-in with Microsoft is not ready yet'); await shot('not-registered'); await press('Back'); await p.locator('.hero h1', { hasText: 'first' }).waitFor()
        })
        await step('servers: first the sign-in of the panel', async () => {
            await hosting('My servers'); await see('Connect your panel'); for (const word of [/create.*server/i, 'Backups', 'Settings', 'This PC']) assert.equal(await p.locator('.view').getByRole('button', { name: word }).or(p.locator('.view').getByRole('tab', { name: word })).count(), 0, String(word)); await p.getByRole('button', { name: 'Continue with Radhey Host' }).waitFor(); await shot('servers-out'); assert.equal(await p.getByRole('button', { name: /Google/ }).count(), 1); await press('Use email and password'); await title(panel.base, 'Sign in to the panel')
            const room = await p.locator('.site-place').boundingBox(), at = await until('the panel is on the screen', () => place(panel.base))
            for (const k of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(room[k] - at[k]) <= 1, `${k}: ${room[k]} and ${at[k]}`)
            await shot('panel-sign-in')
            // the page has no door to the launcher or the computer
            assert.deepEqual(await inPage(panel.base, '({ launcher: typeof window.launcher, node: typeof process + typeof require })'), { launcher: 'undefined', node: 'undefinedundefined' })
            await inPage(panel.base, 'document.querySelector("button").click()'); await title(panel.base, 'Your panel'); assert.equal(await inPage(panel.base, 'matchMedia("(prefers-color-scheme: dark)").matches'), true); await p.locator('.me', { hasText: 'sample-player' }).waitFor(); await shot('panel')
        })
        await step('servers: load, start, restart, stop', async () => {
            await hosting('My servers'); await see('Sample SMP'); await see('38% of 200%'); await see('1.5 GB of 4 GB'); assert.equal(await place(panel.base), null)
            const row = p.locator('.server', { hasText: 'Sample SMP' }); assert.equal(await row.getByRole('button', { name: 'Join' }).isDisabled(), true); assert.match(await p.locator('.server', { hasText: 'Sample bot' }).innerText(), /Suspended/)
            await press('Start', row); await row.getByText('Running').waitFor(); await shot('servers')
            await press('Restart', row); await see('Everybody who plays on it is sent off for a moment'); await press('Restart', p.locator('dialog')); await until('restarted', () => panel.asked.filter(x => x.path.endsWith('/power')).length === 2)
            await press('Stop', row); await press('Stop', p.locator('dialog')); await row.getByText('Offline').waitFor(); assert.deepEqual(panel.asked.filter(x => x.path.endsWith('/power')).map(x => JSON.parse(x.body).signal), ['start', 'restart', 'stop'])
            await press('Start', row); await row.getByText('Running').waitFor(); await press('Console', row); await title(panel.base, 'Panel /server/abcd0001'); await shot('console')
        })
        await step('the panel cannot lead the player away unseen', async () => {
            await inPage(panel.base, 'document.querySelector("#out").click()'); assert.equal(await leaves(), 'https://outside.example/page')
            await inPage(panel.base, 'document.querySelector("#tab").click()'); assert.equal(await leaves(), 'https://outside.example/tab')
            assert.equal(await inPage(panel.base, 'location.pathname'), '/server/abcd0001'); assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1)
        })
        await step('billing: pages, buttons, a window for the payment', async () => {
            await menu('Billing'); await title(website.base, 'Your billing'); await until('billing is on the screen', () => place(website.base)); assert.equal(await place(panel.base), null); await shot('billing')
            await press('Invoices', p.locator('.ways')); await title(website.base, 'Website /invoices'); await p.locator('.way[aria-current]', { hasText: 'Invoices' }).waitFor()
            await press('Back'); await title(website.base, 'Your billing')
            await inPage(website.base, 'document.querySelector("#pay").click()'); await until('the window for the payment', () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length === 2))
            assert.equal(await app.evaluate(({ BrowserWindow }) => { const small = BrowserWindow.getAllWindows().find(x => x.getParentWindow()); return small.webContents.executeJavaScript('typeof window.launcher + typeof require').finally(() => small.destroy()) }), 'undefinedundefined')
        })
        await step('search: the page steps aside, and any page is two words away', async () => {
            await p.keyboard.press('Control+k'); await p.getByRole('combobox').waitFor(); await until('the page steps aside', async () => !await place(website.base)); await shot('search')
            await p.keyboard.press('Escape'); await until('the page comes back', () => place(website.base))
            await p.keyboard.press('Control+k'); await p.getByRole('combobox').fill('ram calc'); await p.keyboard.press('Enter'); await title(website.base, 'Website /tools/ram-calculator')
            await p.keyboard.press('Control+k'); await p.getByRole('combobox').fill('sample smp'); await p.keyboard.press('Enter'); await p.locator('.server h3', { hasText: 'Sample SMP' }).waitFor(); assert.equal(await place(panel.base), null)
            await p.keyboard.press('Control+k'); await p.getByRole('combobox').fill('lag sample smp'); await p.keyboard.press('Enter'); await title(panel.base, 'Panel /server/abcd0001/lag')
        })
        await step('every add-on of a server at Radhey Host', async () => {
            await hosting('My servers'); await see('Ends '); await press('Manage Sample SMP'); await see('Server Expiry'); await see('2 days left'); await see('38% of 200%'); await see('Not switched on for this server in the panel: Mods, Modpacks, Subdomains.'); await shot('cloud')
            const all = await p.locator('.kit b').allInnerTexts(); for (const x of ['Console', 'File Manager', 'Databases', 'Schedules', 'Users', 'Backups', 'Network and DNS', 'Startup', 'Activity', 'Crash Doctor', 'Importer', 'Lag Analyzer', 'Player Manager', 'Plugins', 'Server Config', 'Versions', 'World Installer', 'World Manager', 'World Map', 'API keys', 'Social login']) assert.ok(all.includes(x), x)
            await p.locator('[data-key="cloud-World Map"]').click(); await title(panel.base, 'Panel /server/abcd0001/map'); await until('it is on the screen', () => place(panel.base)); await hosting('My servers'); await press('Manage Sample SMP'); await press('Renew'); await title(website.base, 'Website /services')
        })
        await step('hosting: real numbers, real prices, and the way to a plan', async () => {
            await menu('Hosting'); await see('₹120'); await until('the numbers', async () => /Servers\s*2/.test(await p.locator('.tally').innerText())); await shot('hosting')
            await tab('Cloud plans'); await p.locator('.plan', { hasText: 'Wood' }).waitFor(); await shot('plans'); await p.locator('.plan', { hasText: 'Wood' }).click(); await title(website.base, 'Website /products/minecraft-budget/budget-wood')
        })
        await step('light look, the pages of Radhey Host too', async () => { await press('Light look'); await until('light', () => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource === 'light')); assert.equal(await inPage(panel.base, 'matchMedia("(prefers-color-scheme: light)").matches'), true); await shot('panel-light'); await hosting('My servers'); await see('Sample SMP'); await shot('servers-light'); await menu('Play'); await shot('home-light') })
        await step('signing out of the panel', async () => { await menu('Settings'); await press('Sign out of both'); await press('Sign out', p.locator('dialog')); await see('Not connected'); await p.locator('.me', { hasText: 'Panel and Billing' }).waitFor(); await shot('settings-not-connected'); await press('Connect'); await see('Connect your panel') })
        await step('connecting the panel with the account of the website', async () => {
            await press('Continue with Discord'); await see('The panel did not do that'); await press('Continue with Radhey Host'); const asks = website.base + '/oauth'; await title(asks, 'Let the panel in?'); await until('it is on the screen', () => place(asks)); await shot('connect')
            await inPage(asks, 'document.querySelector("button").click()'); await see('Your panel is connected'); await see('Sample SMP'); await p.locator('h1', { hasText: 'Hosting' }).waitFor(); await shot('connected')
            await menu('Settings'); await p.locator('.facts', { hasText: 'sample-player' }).waitFor(); await see('Radhey Host'); await shot('settings-connected')
        })
        const signOut = async () => { await menu('Settings'); await press('Sign out of both'); await press('Sign out', p.locator('dialog')); await see('Not connected') }
        const box = p => p.locator('dialog', { hasText: 'Finish in your browser' })
        const answers = async more => { const url = await leaves(); assert.ok(url.startsWith(`${google.base}/o/oauth2/`), url); const at = new URL(url).searchParams, back = new URL(at.get('redirect_uri')); back.search = new URLSearchParams({ state: at.get('state'), ...more }); return (await fetch(back)).text() }
        await step('connecting the panel with Google, in the browser', async () => {
            await signOut(); await press('Connect'); await see('Connect your panel'); await press('Continue with Google'); await box(p).waitFor(); await see('the panel opens here by itself'); await shot('google')
            await press('Cancel', box(p)); await until('it is gone', async () => !await box(p).count()); await leaves(); await see('Connect your panel')
            await press('Continue with Google'); await box(p).waitFor(); assert.match(await answers({ code: 'code-g' }), /You can close this page/); await see('Your panel is connected'); await see('Sample SMP'); assert.equal(await box(p).count(), 0)
            assert.equal(google.asked.length, 0)
        })
        await step('Google in the pages themselves: billing, the panel, and a panel that is not ready for it', async () => {
            await signOut(); await menu('Billing'); await title(website.base, 'Your billing'); assert.equal(await inPage(website.base, 'document.querySelector("#who").textContent'), 'signed out')
            await inPage(website.base, 'document.querySelector("#google").click()'); await see('billing opens here by itself'); await until('the page steps aside', async () => !await place(website.base)); await shot('google-billing')
            assert.match(await answers({ code: 'code-g' }), /You can close this page/); await until('signed in', async () => await inPage(website.base, 'document.querySelector("#who")?.textContent').catch(() => null) === 'signed in'); await until('it is back', () => place(website.base)); await shot('google-billing-in')
            const press2 = () => inPage(panel.base, `location.href = '${google.base}/o/oauth2/v2/auth?redirect_uri=' + encodeURIComponent('${panel.base}/auth/social/google/callback') + '&state=x'`)
            await menu('Panel'); await title(panel.base, 'Sign in to the panel'); await press2(); await box(p).waitFor(); await answers({ error: 'access_denied' }); await see('The sign-in with Google was not completed')
            panel.ready.on = false; await press2(); await see('Google cannot be used here yet'); assert.equal(await app.evaluate(() => globalThis.opened), null); await shot('google-not-ready'); panel.ready.on = true
            assert.equal(google.asked.length, 0)
        })
        await step('a page that cannot be reached says so', async () => {
            website.close(); await menu('Billing'); await press('Load again'); await see('cannot be reached'); assert.equal(await place(website.base), null); await shot('unreachable')
        })
        
        await step('the screens cannot reach more than allowed', async () => {
            const found = await p.evaluate(async () => ({ node: typeof process + typeof require, call: await window.launcher.call('constructor'), other: await window.launcher.call('use', '/tmp'), path: await window.launcher.call('openFolder', '../..'), site: await window.launcher.call('siteGo', 'panel', 'https://outside.example/'), name: await window.launcher.call('sitePlace', 'constructor', { x: 0, y: 0, width: 9, height: 9 }), eval: (() => { try { return new Function('return 1')() } catch { return 'blocked' } })() }))
            assert.equal(found.node, 'undefinedundefined'); for (const x of ['call', 'other', 'path', 'site', 'name']) assert.equal(found[x].ok, false, x); assert.equal(found.eval, 'blocked')
            assert.ok(!JSON.stringify(await p.evaluate(() => window.launcher.call('state'))).includes(w.key))
            const before = p.url(); await p.evaluate(() => { location.href = 'https://example.com' }); await p.waitForTimeout(200); assert.equal(p.url(), before)
        })
    },
    game: async () => {
        await step('first start', async () => { await open('00000000-0000-0000-0000-000000000001'); await see('Make your first instance'); await make('long game', true); await shot('new-instance'); await press('Create'); await see('Not downloaded yet'); await p.locator('.hero .btn-main').click(); await see('With the Microsoft account'); assert.equal(await p.locator('.gate input').count(), 0); await shot('sign-in') })
        await step('sign-in refused, then done', async () => {
            await press('Sign in with Microsoft'); await see('Finish in your browser'); assert.match(await browser({ error: 'access_denied' }), /Not signed in/); await p.locator('.gate [role=alert], .gate .notice').first().waitFor()
            w.rules.push(answer('/mc/authentication/login_with_xbox', 403, { errorMessage: 'Invalid app registration, see https://aka.ms/AppRegInfo for more information' }))
            await press('Sign in with Microsoft'); await browser({ code: 'x' }); await see('Mojang'); await shot('not-approved'); w.rules.length = 0
            await press('Sign in with Microsoft'); assert.match(await browser({ code: 'x' }), /You can close this page/); await p.locator('.app').waitFor(); await menu('Play'); await see('Not downloaded yet')
        })
        await step('play', async () => { await p.locator('.hero .btn-main').click(); await see('Running'); await shot('running') })
        await step('closing the window lets the game run, opening again shows it', async () => {
            await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); const seen = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible())
            await until('hidden', async () => !await seen()); await app.evaluate(({ app: x }) => { x.emit('second-instance') }); await until('back', seen)
        })
        await step('stop the game', async () => { await press('Stop'); await see('Stop the game?'); await press('Stop the game'); await see('Ready') })
        await step('single player: no world yet, then one that opens with a click', async () => {
            const [name] = await readdir(join(folder, 'instances')), at = join(folder, 'instances', name, 'minecraft'), { compound, string } = nbt
            assert.equal(await p.getByRole('tab', { name: 'Single player' }).getAttribute('aria-selected'), 'true'); await see('No world yet'); await shot('single-player-none')
            await mkdir(join(at, 'saves', 'New World'), { recursive: true }); await writeFile(join(at, 'saves', 'New World', 'level.dat'), await writeNbt(compound({ Data: compound({ LevelName: string('My valley') }) }))); await rm(join(at, 'called.txt'))
            await menu('Instances'); await menu('Play'); await see('My valley'); await shot('single-player'); await press('Play the world My valley'); await see('Running')
            assert.match(await until('the game has started', () => readFile(join(at, 'called.txt'), 'utf8').catch(() => null)), /--quickPlaySingleplayer\nNew World\s*$/)
            await press('Stop'); await press('Stop the game'); await see('Ready')
        })
        await step('mods', async () => { await menu('Mods'); await p.getByRole('tab', { name: 'Find mods' }).click(); await see('Mod one'); await press('Add Mod one'); await p.locator('.mod').getByText('Installed').waitFor(); await p.getByRole('tab', { name: /Installed/ }).click(); await see('The API'); await shot('mods')
            await p.getByRole('tab', { name: 'One-click sets' }).click(); await press('Add More FPS'); await see('Not made for this version yet: lithium'); await p.getByRole('tab', { name: /Installed/ }).click(); await see('Sodium'); await shot('sets')
        })
        await step('a skin for the shelf', async () => {
            const file = join(home, 'Blue coat.png'), head = Buffer.alloc(60); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head); head.writeUInt32BE(13, 8); head.write('IHDR', 12); head.writeUInt32BE(64, 16); head.writeUInt32BE(64, 20); await writeFile(file, head)
            await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ filePaths: [path] }) }, file); await menu('Skins'); await see('Your shelf is empty'); await press('Add a skin'); await press('Slim arms', p.locator('dialog')); await see('Blue coat'); await see('Back to the usual skin'); await shot('skins')
        })
        await step('damaged download has a clear message', async () => {
            w.rules.push(answer('/client.jar', 200, 'the gamE')); await rm(join(folder, 'versions', '26.4.1', '26.4.1.jar')); await menu('Play'); await press('Play long game')
            await see('A downloaded file is damaged'); await see('Not downloaded yet'); await shot('damaged'); w.rules.length = 0
        })
        await step('a modpack with one click', async () => {
            pack(w, 'good'); w.rules.push((url, body, r) => { if (url.pathname !== '/mods/search' || !url.search.includes('modpack')) return false; r.end(JSON.stringify({ total_hits: 1, hits: [{ project_id: 'good', title: 'Sample pack', author: 'me', description: 'A pack for the test', downloads: 7000, versions: ['26.4.1'] }] })); return true })
            await menu('Modpacks'); await see('A pack for the test'); await shot('modpacks'); await press('Install Sample pack'); await p.locator('.hero h1', { hasText: 'Sample pack' }).waitFor(); w.rules.length = 0
            const [name] = await until('the files of the pack', async () => (await readdir(join(folder, 'instances'))).filter(x => /sample/i.test(x))); assert.deepEqual(await readdir(join(folder, 'instances', name, 'minecraft', 'mods')), ['one.jar'])
        })
        await step('save a server and join it', async () => {
            await hosting('Friends'); await press('Add a server'); const box = p.locator('dialog'); await box.getByLabel('Address').fill('--demo'); await press('Save server', box); await box.locator('.notice').waitFor(); await box.getByLabel('Address').fill(game.address); await box.getByLabel('Name').fill('Friends'); await press('Save server', box)
            await one('Friends').getByText('3 of 20').waitFor(); await shot('saved-servers'); await press('Join Friends'); await p.locator('.pick', { hasText: 'Sample pack' }).click()
            const [pack] = (await readdir(join(folder, 'instances'))).filter(x => /sample/i.test(x)), called = join(folder, 'instances', pack, 'minecraft', 'called.txt'), joined = async () => { const list = await until('the game starts', () => readFile(called, 'utf8').catch(() => null)); assert.ok(list.includes(`--server\n127.0.0.1\n--port\n${game.port}`), list); await see('Ready'); await rm(called) }
            await joined()
            // the same from the page Play: the instance is chosen there already, so nothing is asked
            await menu('Play'); await p.locator('.hero h1', { hasText: 'Sample pack' }).waitFor(); await p.getByRole('tab', { name: 'Multiplayer' }).click(); await one('Friends').getByText('3 of 20').waitFor(); await shot('multiplayer'); await press('Join Friends'); await joined(); assert.equal(await p.locator('dialog').count(), 0)
            await menu('Instances'); await menu('Play'); assert.equal(await p.getByRole('tab', { name: 'Multiplayer' }).getAttribute('aria-selected'), 'true')
        })
        await step('no way to make a server is left; one that an earlier version has made still runs', async () => {
            const none = async () => assert.equal(await p.getByRole('button', { name: /create|importer|with friends/i }).count(), 0)
            await menu('Hosting'); await none(); await shot('hosting'); await hosting('My servers'); await none(); await p.keyboard.press('Control+k'); await p.getByRole('combobox').fill('server'); assert.equal(await p.getByRole('option', { name: /create|importer/i }).count(), 0); await p.keyboard.press('Escape')
            const made = await p.evaluate(async () => { const { value } = await window.launcher.call('host:offer'); return window.launcher.call('host:create', { name: 'My server', kind: 'paper', version: '26.4.1', memory: 1024, eula: true, port: value.port, settings: { motd: 'My server', 'max-players': '10' }, from: { kind: 'new' } }) }); assert.ok(made.ok, JSON.stringify(made))
            await menu('Play'); await hosting('My servers'); await none(); await press('Manage My server'); await press('Start', p.locator('.host-top')); await p.locator('.host-top', { hasText: 'Online' }).waitFor({ timeout: 15000 }); await tab('Console'); await see('Done (1.234s)'); await shot('server-console')
        })
        await step('its console, players, settings and files', async () => {
            const field = p.getByRole('combobox', { name: 'Command' }); await field.fill('join Steve'); await field.press('Enter'); await see('Steve joined the game'); await field.fill('save-all'); await field.press('Enter'); await see('Saved the game'); await field.press('ArrowUp'); assert.equal(await field.inputValue(), 'save-all')
            await p.getByRole('button', { name: 'Errors', exact: true }).click(); assert.equal(await p.locator('.log p:visible').count(), 0); await p.getByRole('button', { name: 'All', exact: true }).click()
            await tab('Players'); await p.locator('.list-row', { hasText: 'Steve' }).getByText('Online').waitFor(); await press('Actions for Steve'); await p.getByRole('menuitem', { name: 'Make operator' }).click(); await press('Make operator', p.locator('dialog')); await p.locator('.list-row', { hasText: 'Steve' }).getByText('Operator').waitFor(); await shot('server-players')
            await tab('Overview'); await see('Running for'); await shot('server-overview'); await tab('Worlds'); await see('In use'); await tab('Files'); await see('server.properties'); await tab('Plugins'); await see('Stop the server to change this'); await tab('Network'); await see('Yes, asked by the launcher'); await shot('server-network'); await tab('Backups'); await press('Back up now'); await see('By hand'); await shot('server-backups')
        })
        await step('join it: the game gets what it needs and goes straight in', async () => {
            await press('Join'); await see('Your game gets a new instance for this server'); await press('Join', p.locator('dialog')); const list = await until('the game joins', async () => { for (const x of await readdir(join(folder, 'instances'))) { const text = /my.server/i.test(x) && await readFile(join(folder, 'instances', x, 'minecraft', 'called.txt'), 'utf8').catch(() => null); if (text) return text } }); assert.match(list, /--server\n127\.0\.0\.1\n--port\n\d+/)
        })
        await step('the window can go while the server runs', async () => {
            const seen = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), away = async n => { await app.evaluate(({ dialog, BrowserWindow }, answer) => { dialog.showMessageBox = async (window, x) => { globalThis.question = x.message; return { response: answer, checkboxChecked: false } }; BrowserWindow.getAllWindows()[0].close() }, n) }
            await away(2); await until('the question', () => app.evaluate(() => globalThis.question === 'A server is still running')); assert.equal(await seen(), true)
            await away(0); await until('hidden', async () => !await seen()); await p.waitForTimeout(300); await app.evaluate(({ app: x }) => { x.emit('second-instance') }); await until('back', seen)
            await hosting('My servers'); const row = p.locator('.server', { hasText: 'My server' }); await row.getByText('Online').waitFor(); await shot('my-servers'); await press('Stop', row); const sure = p.locator('dialog'); await press('Stop', sure); await row.getByText('Offline').waitFor(); await press('Start', row); await row.getByText('Online').waitFor()
        })
        await step('the add-ons while the server runs', async () => {
            const kit = async name => { await tab('Add-ons'); await p.locator(`[data-key="kit-${name}"]`).click() }
            await hosting('My servers'); await press('Manage My server'); await tab('Add-ons'); await shot('add-ons'); assert.deepEqual(await p.locator('.kit b').allInnerTexts().then(x => [x.length, x.join() === [...x].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })).join()]), [19, true], 'from A to Z')
            await kit('Lag Analyzer'); await see('19.5 (5m)'); await see('Look inside with spark'); await shot('lag'); await kit('Crash Doctor'); await see('Copy the report'); await kit('Activity'); await see('Steve joined'); await p.getByRole('button', { name: 'Players', exact: true }).click(); await shot('activity')
            await kit('DNS Records'); await see('Records for your domain'); await kit('Startup'); await see('-jar'); await kit('Versions'); await see('Good to know'); await tab('Players'); await press('Details of Steve'); await see('Nothing is saved about Steve yet')
        })
        await step('the add-ons while it is off: they change what they say', async () => {
            const kit = async name => { await tab('Add-ons'); await p.locator(`[data-key="kit-${name}"]`).click() }, [id] = await readdir(join(folder, 'servers')), at = join(folder, 'servers', id, 'server'), config = async () => parse(await readFile(join(at, 'server.properties'), 'utf8')), light = word => p.locator('.host-top', { hasText: word }).waitFor({ timeout: 15000 })
            await press('Stop'); await light('Offline'); const { compound, string, int } = nbt, level = (await config())['level-name'] || 'world'
            await mkdir(join(at, level, 'region'), { recursive: true }); await writeFile(join(at, level, 'region', 'r.0.0.mca'), await region(0, 0, 9)); await writeFile(join(at, level, 'level.dat'), await writeNbt(compound({ Data: compound({ LevelName: string(level), SpawnX: int(256), SpawnY: int(70), SpawnZ: int(256), GameRules: compound({ keepInventory: string('false'), randomTickSpeed: string('3') }) }) })))
            await kit('Server Config'); await p.locator('#set-max-players').fill('0'); await see('Something is not right yet'); await p.locator('#set-max-players').fill('33'); await p.getByLabel('Second line').fill('welcome'); await press('Green'); await p.keyboard.type('!'); await see('Save 2 changes'); await shot('config'); await press('Save 2 changes'); await see('Saved, for the next start'); const now = await config(); assert.equal(now['max-players'], '33'); assert.match(now.motd, /\nwelcome§a!$/)
            await tab('Files'); await press('More for server.properties'); await p.getByRole('menuitem', { name: 'Earlier versions' }).click(); await p.locator('.dialog .pick').first().click(); await p.waitForFunction(() => /max-players=(?!33)/.test(document.querySelector('.dialog textarea')?.value)); await press('Close', p.locator('dialog'))
            await press('Add'); await p.getByRole('menuitem', { name: 'New file' }).click(); await press('Create', p.locator('dialog')); await p.getByRole('textbox', { name: 'notes.txt' }).fill('hello'); await p.keyboard.press('Control+s'); await see('Saved'); assert.equal(await readFile(join(at, 'notes.txt'), 'utf8'), 'hello'); await press('Close')
            await kit('World Map'); const paint = () => p.evaluate(() => { const x = document.querySelector('.map'); if (!x?.width) return 0; const { data } = x.getContext('2d').getImageData(0, 0, x.width, x.height); let n = 0; for (let i = 0; i < data.length; i += 400) if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 40) n++; return n / (data.length / 400) })
            await until('the map is painted', async () => await paint() > .06); await p.locator('.map').hover({ position: { x: 200, y: 150 } }); await see('at height'); await press('New marker'); await p.locator('dialog').getByLabel('Name').fill('Base'); await press('Save', p.locator('dialog')); await see('Overworld, 256 256'); await shot('map')
            const picture = join(home, 'map.png'); await app.evaluate(({ session }, path) => { session.defaultSession.once('will-download', (event, item) => item.setSavePath(path)) }, picture); await press('Save as a picture'); await until('the picture', () => readFile(picture).then(x => x.length > 20000 && x.subarray(1, 4).toString() === 'PNG').catch(() => false))
            await kit('Game Rules'); await p.getByRole('switch', { name: 'Keep inventory' }).click(); await see('Set with the next start'); await kit('Startup'); await p.getByText('Small', { exact: true }).click(); await press('Save'); await p.locator('.path', { hasText: 'UseSerialGC' }).waitFor(); await press('Start'); await light('Online'); await tab('Console'); await see('gamerule'); await shot('rules-sent')
        })
        await step('the Crash Doctor', async () => {
            await menu('Play'); await make('crash test'); await press('Create'); await p.locator('.hero h1', { hasText: 'crash test' }).waitFor(); await p.locator('.hero .btn-main').click(); await p.getByRole('button', { name: 'Ask the Crash Doctor' }).waitFor({ timeout: 12000 })
            const name = (await readdir(join(folder, 'instances'))).find(x => /crash/i.test(x)), reports = join(folder, 'instances', name, 'minecraft', 'crash-reports'); await mkdir(reports, { recursive: true }); await writeFile(join(reports, 'crash-1.txt'), 'java.lang.OutOfMemoryError: Java heap space')
            await press('Ask the Crash Doctor'); await see('The game ran out of memory'); await shot('doctor'); await press('Change the memory', p.locator('dialog')); await see('Check all files')
        })
        await step('Java options of an instance: a wrong one is refused in words, a right one is kept', async () => {
            await menu('Instances'); await p.locator('.open').first().click(); await p.locator('summary', { hasText: 'Java options' }).click()
            const field = p.getByLabel('Options', { exact: true }); await field.fill('-javaagent:x'); await press('Save changes'); await p.getByText('These Java options are not accepted').waitFor(); await shot('java-options')
            await field.fill('-Xss2M -Dradhey.test=1'); await press('Save changes'); await p.locator('.toasts').getByText('Saved').first().waitFor()
            await menu('Play'); await menu('Instances'); await p.locator('.open').first().click(); assert.equal(await p.getByLabel('Options', { exact: true }).inputValue(), '-Xss2M -Dradhey.test=1')
        })
        await step('settings, light and dark', async () => { await menu('Settings'); await shot('settings-dark'); await press('Light'); await p.waitForTimeout(200); await shot('settings-light'); await menu('Play'); await shot('home-light') })
        await step('online and offline by itself', async () => {
            await app.evaluate(({ net }) => { net.isOnline = () => false }); await p.evaluate(() => dispatchEvent(new Event('offline'))); await p.locator('.me').getByText('Offline').waitFor(); await shot('offline')
            await app.evaluate(({ net }) => { net.isOnline = () => true }); await p.evaluate(() => dispatchEvent(new Event('online'))); await p.locator('.me').getByText('Signed in').waitFor()
        })
        await step('sign out', async () => { await menu('Settings'); await p.getByRole('button', { name: 'Sign out', exact: true }).first().click(); await p.waitForTimeout(300); const sure = p.locator('dialog').getByRole('button', { name: 'Sign out' }); if (await sure.count()) await sure.click(); await p.locator('.me', { hasText: 'Panel and Billing' }).waitFor(); assert.equal(await p.locator('.gate').count(), 0) })
        // the last step, because the launcher is gone after it
        await step('quitting lets the server save first', async () => {
            const [id] = await readdir(join(folder, 'servers')), gone = app.waitForEvent('close', { timeout: 20000 }), port = Number(/^server-port=(\d+)/m.exec(await readFile(join(folder, 'servers', id, 'server', 'server.properties'), 'utf8'))[1])
            await app.evaluate(({ dialog, BrowserWindow }) => { dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false }); setTimeout(() => BrowserWindow.getAllWindows()[0].close(), 50) }); await gone
            await assert.rejects(fetch(`http://127.0.0.1:${port}`))
        })
    },
}
for (part of parts) { n = 0; await PARTS[part](); await close() }
await step('no errors in the console', async () => assert.deepEqual(said.filter(x => !/Content Security Policy|unsafe-eval/.test(x)), []))
await w.close(); panel.close(); website.close(); game.close()
console.log(`${done.length} steps fine, ${((Date.now() - began) / 1000).toFixed(0)} s`)
process.exit()
