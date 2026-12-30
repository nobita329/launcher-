/* The real app on a real (or virtual) screen, against the stand-in servers of world.js. Pictures land in the folder OUT.
   In the test container: tools/box/run.sh app node test/app.mjs */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright'
import { answer, world } from './world.js'
import { fileURLToPath } from 'node:url'

const out = process.env.OUT ?? '/out', root = fileURLToPath(new URL('..', import.meta.url))
await mkdir(out, { recursive: true })
const w = await world()
const home = await mkdtemp(join(tmpdir(), 'app-'))
const addresses = clientId => JSON.stringify({ ...w.launcher.addresses, config: { clientId } })
let n = 0, app, p
const shot = async name => { await p.waitForTimeout(400); try { execFileSync('import', ['-window', 'root', join(out, `${String(++n).padStart(2, '0')}-${name}.png`)]) } catch { await p.screenshot({ path: join(out, `${name}.png`) }) } }
const said = []
const open = async clientId => {
    app = await _electron.launch({ args: [root, '--no-sandbox', `--user-data-dir=${home}/profile`], env: { ...process.env, XDG_DATA_HOME: join(home, 'data'), LAUNCHER_TEST: addresses(clientId) } })
    // instead of the browser of the player: the same way back
    await app.evaluate(({ shell }) => { shell.openExternal = async url => { globalThis.opened = url } })
    p = await app.firstWindow(); p.setDefaultTimeout(6000)
    p.on('pageerror', e => said.push(e.message)); p.on('console', m => m.type() === 'error' && said.push(m.text()))
    await p.waitForSelector('.app,.gate')
}
const press = (name, where = p) => where.getByRole('button', { name, exact: true }).first().click()
const menu = name => press(name, p.locator('.side'))
const see = text => p.getByText(text, { exact: false }).first().waitFor({ timeout: 10000 })
const browser = async more => {
    let url; for (let i = 0; !url && i < 100; i++) { url = await app.evaluate(() => { const x = globalThis.opened; globalThis.opened = null; return x }); if (!url) await p.waitForTimeout(50) }
    const at = new URL(url).searchParams, back = new URL(at.get('redirect_uri')); back.search = new URLSearchParams({ state: at.get('state'), ...more })
    return (await fetch(back)).text()
}
const make = async (name, fabric) => { await press('New instance'); await p.getByLabel('Name').fill(name); await p.waitForFunction(() => !document.querySelector('#version').disabled); if (fabric) { await p.waitForFunction(() => !document.querySelector('input[value=fabric]').disabled); await p.locator('input[value=fabric]').check({ force: true }) } return p }
const done = []
const step = async (name, run) => { try { await run(); done.push(name); console.log('ok  ', name) } catch (error) { console.log('FAIL', name, error.message.split('\n').slice(0, 6).join(' | ')); process.exitCode = 1; await shot(`fail-${name.replace(/\W+/g, '-')}`) } }

await step('first start asks for the application ID', async () => { await open(''); await see('One step before sign-in'); await shot('client-id'); await p.getByLabel('Application (client) ID').fill('abc'); await press('Save ID'); await see('ID'); await p.getByLabel('Application (client) ID').fill('00000000-0000-0000-0000-000000000001'); await press('Save ID'); await see('With the Microsoft account'); await shot('sign-in'); await press('Change the application ID'); await see('One step before sign-in'); await p.getByLabel('Application (client) ID').fill('00000000-0000-0000-0000-000000000001'); await press('Save ID'); await see('With the Microsoft account') })
await step('sign-in refused, then done', async () => {
    await press('Sign in with Microsoft'); await see('Finish in your browser'); await shot('sign-in-browser'); assert.match(await browser({ error: 'access_denied' }), /Not signed in/); await p.locator('.gate [role=alert], .gate .notice').first().waitFor(); await shot('sign-in-refused')
    w.rules.push(answer('/mc/authentication/login_with_xbox', 403, { errorMessage: 'Invalid app registration, see https://aka.ms/AppRegInfo for more information' }))
    await press('Sign in with Microsoft'); await browser({ code: 'x' }); await see('Mojang'); await shot('not-approved'); w.rules.length = 0
    await press('Sign in with Microsoft'); assert.match(await browser({ code: 'x' }), /You can close this page/); await see('Make your first instance'); await shot('home-first')
})
await step('new instance and play', async () => { await make('long game', true); await shot('new-instance'); await press('Create'); await see('Not downloaded yet'); await shot('home'); await p.locator('.hero .btn-main').click(); await see('Running'); await shot('running') })
await step('closing the window lets the game run, opening again shows it', async () => {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await p.waitForTimeout(300)
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), false)
    await app.evaluate(({ app: x }) => { x.emit('second-instance') }); await p.waitForTimeout(300)
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), true)
})
await step('stop the game', async () => { await press('Stop'); await see('Stop the game?'); await shot('stop'); await press('Stop the game'); await see('Ready') })
await step('mods', async () => { await menu('Mods'); await p.getByRole('tab', { name: 'Find mods' }).click(); await see('Mod one'); await p.getByRole('button', { name: /Add|Install/ }).first().click(); await p.waitForTimeout(600); await p.getByRole('tab', { name: /Installed/ }).click(); await see('The API'); await shot('mods') })
await step('damaged download has a clear message', async () => { w.rules.push(answer('/client.jar', 200, 'the gamE')); await menu('Play'); await press('Play long game'); await p.waitForTimeout(500); await menu('Instances'); await p.locator('.open').first().click(); await see('Check all files'); await p.waitForTimeout(500); execFileSync('sh', ['-c', `find ${home}/data -name 26.4.1.jar -delete`]); await p.waitForTimeout(500); if (await p.getByRole('button', { name: 'Stop', exact: true }).count()) { await press('Stop'); await press('Stop the game'); await see('Ready') } await menu('Play'); await press('Play long game'); await see('A downloaded file is damaged'); await see('Not downloaded yet'); await shot('damaged'); w.rules.length = 0 })
await step('settings, light and dark', async () => { await menu('Settings'); await shot('settings-dark'); await press('Light'); await p.waitForTimeout(300); await shot('settings-light'); await menu('Play'); await shot('home-light') })
await step('online and offline by itself', async () => {
    await app.evaluate(({ net }) => { net.isOnline = () => false }); await p.evaluate(() => dispatchEvent(new Event('offline'))); await p.locator('.me').getByText('Offline').waitFor({ timeout: 5000 }); await shot('offline')
    await app.evaluate(({ net }) => { net.isOnline = () => true }); await p.evaluate(() => dispatchEvent(new Event('online'))); await p.locator('.me').getByText('Signed in').waitFor({ timeout: 5000 })
})
await step('sign out', async () => { await menu('Settings'); await press('Sign out'); await p.waitForTimeout(300); const sure = p.locator('dialog').getByRole('button', { name: 'Sign out' }); if (await sure.count()) await sure.click(); await see('With the Microsoft account') })
await step('the screens cannot reach more than allowed', async () => {
    const found = await p.evaluate(async () => ({ node: typeof process + typeof require, call: await window.launcher.call('constructor'), other: await window.launcher.call('use', '/tmp'), path: await window.launcher.call('openFolder', '../..'), eval: (() => { try { return new Function('return 1')() } catch { return 'blocked' } })() }))
    assert.equal(found.node, 'undefinedundefined'); assert.equal(found.call.ok, false); assert.equal(found.other.ok, false); assert.equal(found.path.ok, false); assert.equal(found.eval, 'blocked')
    assert.ok(!JSON.stringify(await p.evaluate(() => window.launcher.call('state'))).includes(w.key))
    const before = p.url(); await p.evaluate(() => { location.href = 'https://example.com' }); await p.waitForTimeout(200); assert.equal(p.url(), before)
})
said.length = said.length && said.every(x => /Content Security Policy|unsafe-eval/.test(x)) ? 0 : said.length
await step('no errors in the console', async () => assert.deepEqual(said, []))
await app.close(); await w.close();
console.log(`${done.length} steps fine`)
process.exit()
