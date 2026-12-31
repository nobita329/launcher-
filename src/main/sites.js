/* The panel and the website of Radhey Host inside the window. Each one is a page of its own beside the screens of the launcher:
   it has no door to the launcher or the computer, and both share one place for cookies, so a sign-in stays for next time. */
import { WebContentsView, net, session, shell } from 'electron'

const STORE = 'persist:radhey-host'
/* Pages that may take over from ours: the sign-in with Discord, and the ones that take a payment */
const HELPERS = ['discord.com', 'razorpay.com', 'cashfree.com', 'phonepe.com', 'payu.in', 'paytm.in', 'paytm.com', 'paypal.com', 'stripe.com', 'mollie.com']
const within = (host, list) => list.some(x => host === x || host.endsWith(`.${x}`))

export class Sites {
    /* `homes` is { panel: 'https://…', billing: 'https://…' }, `tell` gets what the bar above the page shows, `google` hears the
       name of a page where somebody pressed the button of Google */
    constructor({ window, homes, tell, google = () => {}, googleAt = 'https://accounts.google.com/', starts = {} }) {
        Object.assign(this, { window, homes, tell, google, googleAt, starts })
        this.views = new Map(); this.shown = null; this.joining = false
        this.own = Object.values(homes).map(x => new URL(x).host)
        this.session = session.fromPartition(STORE)
        // A button that copies is all these pages need. No camera, no place, no messages
        const may = (contents, permission) => permission === 'clipboard-sanitized-write'
        this.session.setPermissionRequestHandler((contents, permission, answer) => answer(may(contents, permission)))
        this.session.setPermissionCheckHandler(may)
    }
    address(url) { try { const x = new URL(url); return x.protocol === 'https:' || this.own.includes(x.host) ? x : null } catch { return null } }
    outside(url) { const x = this.address(url); if (x) shell.openExternal(x.href) }
    state(name) {
        const one = this.views.get(name)
        if (!one) return { name, host: new URL(this.homes[name]).host, path: '/', title: '', loading: false, back: false, forward: false, failed: null, own: true }
        const contents = one.view.webContents, at = this.address(contents.getURL()) ?? new URL(this.homes[name])
        return { name, host: at.host, path: at.pathname, title: contents.getTitle(), loading: contents.isLoadingMainFrame(), back: contents.navigationHistory.canGoBack(), forward: contents.navigationHistory.canGoForward(), failed: one.failed, own: this.own.includes(at.host) }
    }
    open(name) {
        if (!Object.hasOwn(this.homes, name)) throw new Error('No such page')
        if (this.views.has(name)) return this.views.get(name)
        const view = new WebContentsView({ webPreferences: { session: this.session, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: false, devTools: false } })
        const one = { view, failed: null }
        this.views.set(name, one)
        view.setBackgroundColor('#00000000')
        view.setVisible(false)
        this.window.contentView.addChildView(view)
        const contents = view.webContents, tell = () => { if (!contents.isDestroyed()) this.tell(this.state(name)) }
        for (const what of ['did-start-loading', 'did-stop-loading', 'did-navigate', 'did-navigate-in-page', 'page-title-updated']) contents.on(what, tell)
        for (const what of ['did-navigate', 'did-navigate-in-page']) contents.on(what, () => {
            // Back from the sign-in at another site, and past the sign-in of the panel: the player is in
            const at = this.joining && name === 'panel' && this.address(contents.getURL())
            if (at && at.origin === new URL(this.homes.panel).origin && !at.pathname.startsWith('/auth/')) { this.joining = false; this.tell({ ...this.state(name), joined: true }) }
        })
        contents.on('did-start-navigation', now => { if (now.isMainFrame && !now.isSameDocument) one.failed = null })
        contents.on('did-fail-load', (event, code, text, url, main) => { if (main && code !== -3) { one.failed = text || String(code); this.arrange(); tell() } })
        contents.on('did-navigate', () => this.arrange())
        contents.on('render-process-gone', () => { one.failed = 'The page stopped working'; this.arrange(); tell() })
        // Google refuses to work inside a program. The launcher begins anew, in the browser of the player
        for (const what of ['will-navigate', 'will-redirect']) contents.on(what, event => { if (event.isMainFrame !== false && this.toGoogle(event.url)) { event.preventDefault(); this.google(name, name === 'panel' && !!this.address(contents.getURL())?.pathname.startsWith('/account')) } })
        contents.on('will-navigate', event => { if (!event.defaultPrevented && !this.fits(contents, event.url)) { event.preventDefault(); this.outside(event.url) } })
        contents.setWindowOpenHandler(({ url, disposition }) => {
            const to = this.address(url)
            if (to && this.own.includes(to.host)) { setImmediate(() => { if (!contents.isDestroyed()) contents.loadURL(to.href) }); return { action: 'deny' } }
            // Banks confirm a payment in a small window. An ordinary link goes to the browser of the player
            if (disposition === 'new-window' && (url === 'about:blank' || to)) return { action: 'allow', overrideBrowserWindowOptions: { parent: this.window, width: 520, height: 720, autoHideMenuBar: true, webPreferences: { session: this.session, sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false } } }
            this.outside(url)
            return { action: 'deny' }
        })
        // The name of the machine stands in the title, so that everybody sees whose page a small window is
        contents.on('did-create-window', small => {
            small.webContents.setWindowOpenHandler(({ url }) => { this.outside(url); return { action: 'deny' } })
            small.on('page-title-updated', (event, title) => { event.preventDefault(); small.setTitle(`${this.address(small.webContents.getURL())?.host ?? ''} ${title}`.trim()) })
        })
        contents.on('before-input-event', (event, key) => {
            if (key.type !== 'keyDown') return
            if (key.key === 'F5' || (key.control && key.key.toLowerCase() === 'r')) { event.preventDefault(); this.act(name, 'reload') }
            else if (key.control && key.key.toLowerCase() === 'k' && !key.shift) { event.preventDefault(); this.window.webContents.focus(); this.tell({ ...this.state(name), search: true }) }
        })
        contents.loadURL(new URL(this.starts[name] ?? '/', this.homes[name]).href).catch(() => {})
        return one
    }
    /* From one of our pages only to ours, to the helpers, and to a sign-in that leads back to ours. A helper may go on to any
       bank, and from there back to us */
    fits(contents, url) {
        const to = this.address(url), from = this.address(contents.getURL()), back = to && this.address(to.searchParams.get('redirect_uri'))
        return !!to && (this.own.includes(to.host) || within(to.host, HELPERS) || (!!back && this.own.includes(back.host)) || (!!from && !this.own.includes(from.host)))
    }
    /* A sign-in at Google that is meant to come back to one of our pages */
    toGoogle(url) { if (!url.startsWith(this.googleAt) || !URL.canParse(url)) return false; const back = this.address(new URL(url).searchParams.get('redirect_uri')); return !!back && this.own.includes(back.host) }
    /* Where one of our addresses sends somebody, without going there. What it writes into the cookies stays for the page */
    leads(name, way) {
        const home = new URL(this.homes[name]), url = new URL(way, home)
        if (url.origin !== home.origin) throw new Error('This way leads out of the page')
        return new Promise((yes, no) => {
            const question = net.request({ url: url.href, session: this.session, useSessionCookies: true, redirect: 'manual' }), late = setTimeout(() => { question.abort(); no(Object.assign(new Error('No answer'), { code: 'ETIMEDOUT' })) }, 15000)
            question.on('redirect', (status, method, to) => { clearTimeout(late); question.abort(); yes(to) })
            question.on('response', answer => { clearTimeout(late); answer.on('data', () => {}); answer.on('error', () => {}); yes(null) })
            question.on('error', error => { clearTimeout(late); no(error) })
            question.end()
        })
    }
    /* Back from Google: the page that began the sign-in ends it */
    finish(name, url, more = false) {
        if (new URL(url).origin !== new URL(this.homes[name]).origin) throw new Error('This way leads out of the page')
        if (name === 'panel' && !more) return this.connect(url)
        this.open(name).view.webContents.loadURL(url).catch(() => {})
        return true
    }
    /* Opens the sign-in at another site in the page of the panel. From there it comes back to the panel by itself */
    connect(url) {
        const to = this.address(url)
        if (!to) throw new Error('No address for the sign-in')
        const { view } = this.open('panel')
        this.joining = true
        view.webContents.loadURL(to.href).catch(() => {})
        return true
    }
    /* The screens say where the page belongs. Without a place, or when it could not be loaded, it is hidden */
    place(name, at) {
        if (name) {
            const box = Object.fromEntries(['x', 'y', 'width', 'height'].map(k => [k, Math.round(Number(at?.[k]))]))
            if (Object.values(box).some(x => !Number.isFinite(x) || x < 0 || x > 20000)) throw new Error('No place for the page')
            this.open(name).view.setBounds(box)
        }
        this.shown = name ?? null
        this.arrange()
        return name ? this.state(name) : null
    }
    arrange() { for (const [name, one] of this.views) one.view.setVisible(name === this.shown && !one.failed) }
    go(name, way) {
        const to = new URL(String(way ?? '/'), this.homes[name])
        if (to.origin !== new URL(this.homes[name]).origin) throw new Error('This way leads out of the page')
        const fresh = !this.views.has(name)
        if (fresh) this.starts = { ...this.starts, [name]: to.pathname + to.search + to.hash }
        const { view } = this.open(name)
        if (!fresh) view.webContents.loadURL(to.href).catch(() => {})
        return true
    }
    act(name, what) {
        const { view } = this.open(name), contents = view.webContents, past = contents.navigationHistory
        if (what === 'back') { if (past.canGoBack()) past.goBack() }
        else if (what === 'forward') { if (past.canGoForward()) past.goForward() }
        else if (what === 'reload') contents.reload()
        else if (what === 'home') return this.go(name, this.homePath(name))
        else if (what === 'browser') this.outside(contents.getURL() || this.homes[name])
        else throw new Error('No such button')
        return true
    }
    homePath(name) { const x = new URL(this.homes[name]); return name === 'billing' ? '/dashboard' : x.pathname }
    /* A question to the panel with the sign-in from its page, as its own scripts send it */
    async ask(path, { method = 'GET', body, accept = 'application/json' } = {}) {
        const home = new URL(this.homes.panel), url = new URL(path, home)
        if (url.origin !== home.origin) throw new Error('Not the panel')
        const [key] = await this.session.cookies.get({ url: home.href, name: 'XSRF-TOKEN' })
        return this.session.fetch(url.href, {
            method, credentials: 'include', redirect: 'manual', signal: AbortSignal.timeout(15000), ...body && { body: JSON.stringify(body) },
            headers: { accept, 'x-requested-with': 'XMLHttpRequest', referer: `${home.origin}/`, ...body && { 'content-type': 'application/json' }, ...key && { 'x-xsrf-token': decodeURIComponent(key.value) } },
        })
    }
    /* Forgets the sign-ins of both pages */
    async forget() {
        this.joining = false
        await this.session.clearStorageData()
        for (const name of this.views.keys()) this.go(name, this.homePath(name))
        return true
    }
    close() { for (const { view } of this.views.values()) if (!view.webContents.isDestroyed()) view.webContents.close(); this.views.clear() }
}
