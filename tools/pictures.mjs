/* Opens every screen with sample data in a browser and takes pictures of it, dark and light. `node tools/pictures.mjs [folder] [names…]` */
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname } from 'node:path'
import { problem } from '../src/core/errors.js'
import { fileURLToPath } from 'node:url'

const [out = 'work/pictures', ...only] = process.argv.slice(2)
const root = fileURLToPath(new URL('../src/ui/', import.meta.url))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.woff2': 'font/woff2' }
const server = createServer(async (q, r) => { try { const f = root + q.url.slice(1); const data = await readFile(f); r.setHeader('content-type', types[extname(f)] ?? 'application/octet-stream'); r.end(data) } catch { r.statusCode = 404; r.end() } })
await new Promise(go => server.listen(0, '127.0.0.1', go))
const job = { kind: 'play', instance: 'plain-newest-02', phase: 'assets', done: 412e6, total: 968e6, speed: 11.4e6 }
const mod = (id, title, author, text, downloads) => ({ id, title, author, text, downloads })
const found = { total: 40, mods: [mod('a', 'Sample mod one', 'sample author', 'What the author wrote about the mod stands here, at most two lines of it.', 1200), mod('b', 'Sample mod two', 'another author', 'A second description, a little longer than the first one, so that it is clear what happens when the text does not fit into the row any more and has to end after two lines of it, because there is no more room.', 860), mod('c', 'Sample mod three', 'sample author', 'Short.', 25)] }
const installed = [{ file: 'sample-one.jar', project: 'a', title: 'Sample mod one', version: '1.4.0', text: 'What the author wrote about the mod stands here.', on: true, size: 1.2e6 }, { file: 'sample-three.jar', project: 'c', title: 'Sample mod three', version: '0.9', text: 'Short.', on: false, size: 3e5 }, { file: 'my-own-mod.jar', on: true, size: 88e3 }]
const press = name => p => p.getByRole('button', { name, exact: true }).first().click()
const menu = name => p => p.locator('.side').getByRole('button', { name, exact: true }).click()
const SCREENS = {
    'sign-in': { state: { account: null } },
    'sign-in-browser': { state: { account: null, signIn: { step: 'browser' } } },
    'sign-in-code': { state: { account: null, signIn: { step: 'code', code: 'ABCD-EFGH', address: 'https://www.microsoft.com/link' } } },
    'sign-in-refused': { state: { account: null }, fail: { signIn: problem('NOT_OWNED') }, run: press('Sign in with Microsoft') },
    'no-client-id': { state: { account: null, app: { clientId: false } } },
    home: {}, 'home-menu': { run: press('Choose another instance') },
    'home-download': { state: { job } },
    'home-running': { state: { running: ['survival-7f3a'] } },
    'home-offline': { fail: { play: problem('OFFLINE') }, run: p => p.locator('.hero .btn-main').click() },
    'home-disk-full': { fail: { play: problem('DISK_FULL', { need: 1.4e9, free: 3.1e8 }) }, run: p => p.locator('.hero .btn-main').click() },
    'home-first': { state: { instances: [] } },
    instances: { run: menu('Instances') },
    'instances-download': { state: { job }, run: menu('Instances') },
    'new-instance': { run: async p => { await menu('Instances')(p); await press('New instance')(p); await p.waitForTimeout(200) } },
    instance: { run: async p => { await menu('Instances')(p); await p.locator('.open').first().click() } },
    'mods-find': { found, mods: installed, run: async p => { await menu('Mods')(p); await p.getByRole('tab', { name: 'Find mods' }).click() } },
    'mods-installed': { mods: installed, run: menu('Mods') },
    'mods-no-loader': { state: { settings: { current: 'old-world-11' } }, run: menu('Mods') },
    settings: { run: menu('Settings') },
}
await mkdir(out, { recursive: true })
const b = await chromium.launch()
let bad = 0
const todo = Object.entries(SCREENS).filter(([name]) => !only.length || only.includes(name)).flatMap(([name, one]) => ['dark', 'light'].flatMap(look => [[1180, 760], [940, 620]].map(([w, hh]) => ({ name, one, look, w, hh }))))
const take = async ({ name, one, look, w, hh }) => {
    const p = await b.newPage({ viewport: { width: w, height: hh }, colorScheme: look })
    const say = text => { bad++; console.log(name, look, w, text) }
    p.on('pageerror', e => say(e.message)); p.on('console', m => m.type() === 'error' && say(m.text()))
    await p.addInitScript(x => Object.assign(window, x), { __look: look, __state: one.state, __fail: one.fail, __mods: one.mods, __found: one.found })
    await p.addInitScript({ path: fileURLToPath(new URL('mock.js', import.meta.url)) })
    await p.goto(`http://127.0.0.1:${server.address().port}/index.html`)
    await p.waitForSelector('.app,.gate')
    await one.run?.(p)
    await p.waitForTimeout(350)
    const wide = await p.evaluate(() => [...document.querySelectorAll('body *')].filter(x => { const r = x.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1) && !x.closest('.gate-pic,.stage,.head-pic,.tile') }).slice(0, 3).map(x => x.className || x.tagName))
    if (wide.length) say(`too wide: ${wide}`)
    await p.screenshot({ path: `${out}/${name}-${look}${w === 940 ? '-small' : ''}.png` })
    await p.close()
}
// four at a time
await Promise.all([1, 2, 3, 4].map(async () => { while (todo.length) await take(todo.shift()) }))
await b.close(); server.close()
console.log(bad ? `${bad} problems` : 'no problems')
