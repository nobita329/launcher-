/* The window and everything that only a desktop can do. The work itself is in src/core. */
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, nativeTheme, net, protocol, safeStorage, screen, session, shell, Tray } from 'electron'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CALLS, Launcher } from '../core/launcher.js'
import { plain } from '../core/errors.js'
import { inside } from '../core/files.js'
import { Sites } from './sites.js'

const root = fileURLToPath(new URL('../../', import.meta.url))
const ui = join(root, 'src', 'ui')
const config = JSON.parse(readFileSync(join(root, 'config', 'app.json'), 'utf8'))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.woff2': 'font/woff2' }
const COLOURS = { dark: { color: '#00000000', symbolColor: '#f4f4f5' }, light: { color: '#00000000', symbolColor: '#111113' } }
const PAGE = 'app://launcher/index.html'
const TOP = 55

app.setName('Radhey Launcher')
if (process.platform === 'win32') app.setAppUserModelId('in.radheyhost.launcher')
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true } }])

/* Large files do not belong into the roaming profile of Windows, so the games have a folder of their own */
const games = process.platform === 'win32' ? join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'RadheyLauncher')
    : process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support', 'RadheyLauncher') : join(process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'), 'radhey-launcher')

let window = null
let sites = null
const safe = () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text')
// Only in a copy that was started from the source: other servers for the tests
const testing = !app.isPackaged && process.env.LAUNCHER_TEST ? JSON.parse(process.env.LAUNCHER_TEST) : null
const web = url => { if (/^https:\/\//.test(url) || (testing && (url.startsWith(testing.auth?.microsoft) || url.startsWith(testing.google)))) shell.openExternal(url); return true }
const show = async path => { const trouble = await shell.openPath(path); if (trouble) throw Object.assign(new Error(trouble), { code: 'EACCES' }); return true }
/* What somebody may choose for a server or for the shelf of skins */
const CHOICES = {
    world: { title: 'Choose the folder of a world', properties: ['openDirectory'] }, server: { title: 'Choose the folder of a server', properties: ['openDirectory'] },
    'world-zip': { title: 'Choose the zip file of a world', filters: [{ name: 'Zip file', extensions: ['zip'] }] }, backup: { title: 'Choose a backup', filters: [{ name: 'Backup', extensions: ['zip'] }] },
    file: { title: 'Choose a file' }, jar: { title: 'Choose a .jar file', filters: [{ name: 'Java file', extensions: ['jar'] }] }, pack: { title: 'Choose a modpack', filters: [{ name: 'Modpack', extensions: ['mrpack'] }] }, skin: { title: 'Choose a skin', filters: [{ name: 'Picture', extensions: ['png'] }] },
}
const host = {
    pickFile: async what => (await dialog.showOpenDialog(window, { properties: ['openFile'], ...CHOICES[what] })).filePaths[0],
    pickSave: async name => (await dialog.showSaveDialog(window, { title: 'Save', defaultPath: join(app.getPath('downloads'), name), filters: [{ name: extname(name).slice(1), extensions: [extname(name).slice(1)] }] })).filePath || null,
    // Starting with the computer: in the background, so that no window jumps up. A copy started from the source would register Electron itself
    login: on => { if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] }); return true },
    online: () => net.isOnline(), browse: web, copy: text => clipboard.writeText(text), show, trash: path => shell.trashItem(path),
    safe, close: text => safeStorage.encryptString(text).toString('base64'), open: text => safeStorage.decryptString(Buffer.from(text, 'base64')),
    front: () => { if (window?.isMinimized()) window.restore(); window?.focus() },
    pickFolder: async now => (await dialog.showOpenDialog(window, { title: 'Choose the game folder', defaultPath: now, properties: ['openDirectory', 'createDirectory'] })).filePaths[0],
    pickJava: async () => (await dialog.showOpenDialog(window, { title: 'Choose Java', properties: ['openFile'], filters: process.platform === 'win32' ? [{ name: 'Java', extensions: ['exe'] }] : [] })).filePaths[0],
    licences: () => show(join(root, 'LICENCES.txt').replace('app.asar', 'app.asar.unpacked')),
    colours: look => { if (window && process.platform !== 'darwin' && COLOURS[look]) window.setTitleBarOverlay({ ...COLOURS[look], height: TOP }); return true },
    sites: () => { if (!sites) throw new Error('No window'); return sites },
    panel: (path, options) => host.sites().ask(path, options),
}

/* While the window is away and something still runs, a small picture next to the clock brings it back */
let tray = null
const showUp = () => { if (!window) return open(); window.show(); host.front(); untray() }
const untray = () => { tray?.destroy(); tray = null }
const intray = () => {
    if (!tray) { try { tray = new Tray(nativeImage.createFromPath(join(root, 'build', 'icon.png')).resize({ width: 32, height: 32 })) } catch { return false } tray.on('click', showUp) }
    const on = launcher.hosting.list().filter(x => ['running', 'starting', 'stopping'].includes(x.state))
    tray.setToolTip(on.length ? `Radhey Launcher: ${on.map(x => x.name).join(', ')}`.slice(0, 120) : 'Radhey Launcher')
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Radhey Launcher', click: showUp }, { type: 'separator' }, ...on.map(x => ({ label: `Stop ${x.name}`, enabled: x.state !== 'stopping', click: () => launcher.hosting.stop(x.id) })), { type: 'separator' }, { label: on.length ? 'Stop servers and quit' : 'Quit', click: () => quit() }]))
    return true
}
/* Servers get the time to save their worlds. Only then the launcher ends */
let ending = null
const quit = () => ending ??= (async () => { leaving = true; launcher.importer.closeAll(); launcher.cancel(); launcher.cancelSignIn(); launcher.cancelGoogle(); if (launcher.hosting.live.size) intray(); await launcher.hosting.stopAll().catch(() => {}); untray()
    // A game that is still played keeps the launcher in the background until it ends
    if (launcher.games.size) { window?.hide(); leaving = false; ending = null; launcher.hosting.leaving = false; return }
    ended = true; app.quit() })()
let ended = false
const closing = async () => {
    const n = launcher.hosting.live.size
    let { behind } = launcher.settings
    if (behind === 'ask') {
        const { response, checkboxChecked } = await dialog.showMessageBox(window, { type: 'question', title: 'Radhey Launcher', message: n === 1 ? 'A server is still running' : `${n} servers are still running`, detail: 'It can go on in the background; the launcher is next to the clock then. Or it is stopped, and the world is saved first.', buttons: ['Keep running', 'Stop and quit', 'Cancel'], defaultId: 0, cancelId: 2, noLink: true, checkboxLabel: 'Always do this' })
        if (response === 2) return
        behind = response === 0 ? 'keep' : 'stop'
        if (checkboxChecked) await launcher.set({ behind })
    }
    if (behind === 'keep') { if (intray()) window?.hide(); else window?.minimize() } else { window?.hide(); quit() }
}

const open = () => {
    const { width, height } = screen.getPrimaryDisplay().workAreaSize
    window = new BrowserWindow({
        width: Math.min(1180, width), height: Math.min(760, height), minWidth: Math.min(940, width), minHeight: Math.min(600, height), show: false, title: 'Radhey Launcher', backgroundColor: launcher.settings.look === 'light' ? '#f2f2f3' : '#09090a',
        titleBarStyle: 'hidden', titleBarOverlay: { ...COLOURS.dark, height: TOP }, icon: join(root, 'build', 'icon.png'),
        webPreferences: { preload: join(root, 'src', 'main', 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false, devTools: !app.isPackaged },
    })
    window.removeMenu()
    // Started together with the computer: next to the clock and nothing else
    const quiet = process.argv.includes('--hidden') && !opened
    opened = true
    window.once('ready-to-show', () => quiet && intray() ? null : testing ? window.showInactive() : window.show())
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', event => event.preventDefault())
    // While a game runs the launcher stays in the background, so that it can note when the game ends and whether it crashed
    window.on('close', event => { if (leaving) { if (!ended && launcher.hosting.live.size) { event.preventDefault(); window.hide() } return } if (launcher.hosting.live.size) { event.preventDefault(); closing() } else if (launcher.games.size) { event.preventDefault(); window.hide() } })
    const own = { ...config, ...testing?.config }
    sites = new Sites({ window, homes: { panel: own.panel, billing: own.website }, starts: { billing: '/dashboard' }, google: (name, more) => { launcher.google(name, more).catch(error => { if (error.code !== 'CANCELLED') launcher.emit('problem', plain(error)) }) }, ...testing?.google && { googleAt: testing.google }, tell: state => { if (window && !window.webContents.isDestroyed()) window.webContents.send('site', state) } })
    // The computer shuts down: every server gets the word to save, as far as the time allows
    for (const name of ['query-session-end', 'session-end']) window.on(name, () => { launcher.hosting.stopAll().catch(() => {}) })
    window.on('closed', () => { sites?.close(); sites = null; window = null })
    window.loadURL(PAGE)
}

let launcher = null
let leaving = false
let opened = false
if (!app.requestSingleInstanceLock()) app.quit()
else {
    app.on('second-instance', () => { if (launcher?.folder) showUp() })
    app.on('window-all-closed', () => app.quit())
    app.on('before-quit', event => { if (launcher?.hosting.live.size && !ended) { event.preventDefault(); quit() } else { leaving = true; launcher?.importer.closeAll(); launcher?.cancel(); launcher?.cancelSignIn(); launcher?.cancelGoogle() } })
    app.whenReady().then(async () => {
        protocol.handle('app', async question => {
            const { host: name, pathname } = new URL(question.url)
            const type = TYPES[extname(pathname)]
            if (name !== 'launcher' || !type) return new Response(null, { status: 404 })
            // The rules of the add-ons are used by the core too, so they have a folder next to the screens
            const way = decodeURIComponent(pathname).slice(1), shared = way.startsWith('addons/')
            try { return new Response(await readFile(shared ? inside(join(root, 'src', 'addons'), way.slice(7)) : inside(ui, way)), { headers: { 'content-type': type, 'x-content-type-options': 'nosniff' } }) } catch { return new Response(null, { status: 404 }) }
        })
        session.defaultSession.setPermissionRequestHandler((contents, permission, answer) => answer(false))
        session.defaultSession.setPermissionCheckHandler(() => false)
        launcher = new Launcher({ home: app.getPath('userData'), folder: games, config: { ...config, ...testing?.config }, version: app.getVersion(), host, addresses: testing ?? {}, packed: app.isPackaged ? join(process.resourcesPath, 'java') : null, official: testing ? null : process.platform === 'darwin' ? join(app.getPath('appData'), 'minecraft') : process.platform === 'win32' ? join(app.getPath('appData'), '.minecraft') : join(homedir(), '.minecraft') })
        const send = name => data => { if (window && !window.webContents.isDestroyed()) window.webContents.send(name, data) }
        for (const name of ['state', 'progress', 'problem', 'host', 'console']) launcher.on(name, send(name))
        // how much memory is free on the computer of the tests is not what they are about
        if (testing?.room) launcher.hosting.room = () => testing.room
        // and a slow computer, where the news about a server comes after the answer to a call, is played every time
        if (testing?.late) launcher.hosting.late = testing.late
        launcher.on('host', () => { if (tray) intray() })
        // The pages of Radhey Host follow the look of the launcher
        const theme = () => { if (nativeTheme.themeSource !== launcher.settings.look) nativeTheme.themeSource = launcher.settings.look }
        launcher.on('state', theme)
        launcher.on('started', () => { if (launcher.settings.hide) window?.minimize() })
        launcher.on('ended', () => { if (window && !window.isVisible()) { if (launcher.games.size) return; if (launcher.hosting.live.size) return intray(); leaving = true; app.quit() } else if (launcher.settings.hide) host.front() })
        ipcMain.handle('call', async (event, name, args) => {
            if (event.senderFrame?.url.split('#')[0] !== PAGE || !Object.hasOwn(CALLS, name) || !Array.isArray(args)) return { ok: false, error: plain(new Error('Not allowed')) }
            try { return { ok: true, value: await CALLS[name](launcher, ...args) } } catch (error) { return { ok: false, error: plain(error) } }
        })
        await launcher.begin()
        theme()
        open()
        launcher.attend()
        launcher.hosting.wake()
    }).catch(error => { const { title, text, detail } = plain(error); dialog.showErrorBox(title, [text, detail].filter(Boolean).join('\n\n')); app.exit(1) })
}
