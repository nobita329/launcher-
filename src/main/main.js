/* The window and everything that only a desktop can do. The work itself is in src/core. */
import { app, BrowserWindow, clipboard, dialog, ipcMain, net, protocol, safeStorage, screen, session, shell } from 'electron'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CALLS, Launcher } from '../core/launcher.js'
import { plain } from '../core/errors.js'
import { inside } from '../core/files.js'

const root = fileURLToPath(new URL('../../', import.meta.url))
const ui = join(root, 'src', 'ui')
const config = JSON.parse(readFileSync(join(root, 'config', 'app.json'), 'utf8'))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.woff2': 'font/woff2' }
const COLOURS = { dark: { color: '#00000000', symbolColor: '#f4f4f5' }, light: { color: '#00000000', symbolColor: '#111113' } }
const PAGE = 'app://launcher/index.html'

app.setName('Radhey Launcher')
if (process.platform === 'win32') app.setAppUserModelId('in.radheyhost.launcher')
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true } }])

/* Large files do not belong into the roaming profile of Windows, so the games have a folder of their own */
const games = process.platform === 'win32' ? join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'RadheyLauncher')
    : process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support', 'RadheyLauncher') : join(process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'), 'radhey-launcher')

let window = null
const safe = () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text')
// Only in a copy that was started from the source: other servers for the tests
const testing = !app.isPackaged && process.env.LAUNCHER_TEST ? JSON.parse(process.env.LAUNCHER_TEST) : null
const web = url => { if (/^https:\/\//.test(url) || (testing && url.startsWith(testing.auth?.microsoft))) shell.openExternal(url); return true }
const show = async path => { const trouble = await shell.openPath(path); if (trouble) throw Object.assign(new Error(trouble), { code: 'EACCES' }); return true }
const host = {
    online: () => net.isOnline(), browse: web, copy: text => clipboard.writeText(text), show, trash: path => shell.trashItem(path),
    safe, close: text => safeStorage.encryptString(text).toString('base64'), open: text => safeStorage.decryptString(Buffer.from(text, 'base64')),
    front: () => { if (window?.isMinimized()) window.restore(); window?.focus() },
    pickFolder: async now => (await dialog.showOpenDialog(window, { title: 'Choose the game folder', defaultPath: now, properties: ['openDirectory', 'createDirectory'] })).filePaths[0],
    pickJava: async () => (await dialog.showOpenDialog(window, { title: 'Choose Java', properties: ['openFile'], filters: process.platform === 'win32' ? [{ name: 'Java', extensions: ['exe'] }] : [] })).filePaths[0],
    licences: () => show(join(root, 'LICENCES.txt').replace('app.asar', 'app.asar.unpacked')),
    colours: look => { if (window && process.platform !== 'darwin' && COLOURS[look]) window.setTitleBarOverlay({ ...COLOURS[look], height: 43 }); return true },
}

const open = () => {
    const { width, height } = screen.getPrimaryDisplay().workAreaSize
    window = new BrowserWindow({
        width: Math.min(1180, width), height: Math.min(760, height), minWidth: Math.min(940, width), minHeight: Math.min(600, height), show: false, title: 'Radhey Launcher', backgroundColor: launcher.settings.look === 'light' ? '#f2f2f3' : '#09090a',
        titleBarStyle: 'hidden', titleBarOverlay: { ...COLOURS.dark, height: 43 }, icon: join(root, 'build', 'icon.png'),
        webPreferences: { preload: join(root, 'src', 'main', 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false, devTools: !app.isPackaged },
    })
    window.removeMenu()
    window.once('ready-to-show', () => window.show())
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', event => event.preventDefault())
    // While a game runs the launcher stays in the background, so that it can note when the game ends and whether it crashed
    window.on('close', event => { if (launcher.games.size && !leaving) { event.preventDefault(); window.hide() } })
    window.on('closed', () => { window = null })
    window.loadURL(PAGE)
}

let launcher = null
let leaving = false
if (!app.requestSingleInstanceLock()) app.quit()
else {
    app.on('second-instance', () => { if (!window) return; window.show(); host.front() })
    app.on('window-all-closed', () => app.quit())
    app.on('before-quit', () => { leaving = true; launcher?.cancel(); launcher?.cancelSignIn() })
    app.whenReady().then(async () => {
        protocol.handle('app', async question => {
            const { host: name, pathname } = new URL(question.url)
            const type = TYPES[extname(pathname)]
            if (name !== 'launcher' || !type) return new Response(null, { status: 404 })
            try { return new Response(await readFile(inside(ui, decodeURIComponent(pathname).slice(1))), { headers: { 'content-type': type, 'x-content-type-options': 'nosniff' } }) } catch { return new Response(null, { status: 404 }) }
        })
        session.defaultSession.setPermissionRequestHandler((contents, permission, answer) => answer(false))
        session.defaultSession.setPermissionCheckHandler(() => false)
        launcher = new Launcher({ home: app.getPath('userData'), folder: games, config: { ...config, ...testing?.config }, version: app.getVersion(), host, addresses: testing ?? {} })
        const send = name => data => { if (window && !window.webContents.isDestroyed()) window.webContents.send(name, data) }
        for (const name of ['state', 'progress', 'problem']) launcher.on(name, send(name))
        launcher.on('started', () => { if (launcher.settings.hide) window?.minimize() })
        launcher.on('ended', () => { if (window && !window.isVisible()) { if (launcher.games.size) return; leaving = true; app.quit() } else if (launcher.settings.hide) host.front() })
        ipcMain.handle('call', async (event, name, args) => {
            if (event.senderFrame?.url.split('#')[0] !== PAGE || !Object.hasOwn(CALLS, name) || !Array.isArray(args)) return { ok: false, error: plain(new Error('Not allowed')) }
            try { return { ok: true, value: await CALLS[name](launcher, ...args) } } catch (error) { return { ok: false, error: plain(error) } }
        })
        await launcher.begin()
        open()
        launcher.attend()
    }).catch(error => { const { title, text, detail } = plain(error); dialog.showErrorBox(title, [text, detail].filter(Boolean).join('\n\n')); app.exit(1) })
}
