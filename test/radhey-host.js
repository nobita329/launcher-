/* Stand-ins for what belongs to Radhey Host and to servers: a game server that answers a ping, modpacks, the panel and the website. */
import { createServer as listen } from 'node:http'
import { createServer } from 'node:net'
import { deflateRawSync } from 'node:zlib'
import { sha } from './world.js'

/* ---- a game server ---- */
export const machine = async reply => {
    const server = createServer(line => { line.on('error', () => {}); line.once('data', data => reply(line, data)) })
    await new Promise(go => server.listen(0, '127.0.0.1', go))
    return { address: `127.0.0.1:${server.address().port}`, port: server.address().port, close: () => server.close() }
}
const long = n => { const out = []; do { out.push(n > 127 ? n & 127 | 128 : n); n >>>= 7 } while (n); return Buffer.from(out) }
export const status = text => { const data = Buffer.from(text), inside = Buffer.concat([Buffer.from([0]), long(data.length), data]); return Buffer.concat([long(inside.length), inside]) }

/* ---- modpacks ---- */
/* The smallest zip file: names and data */
const zip = files => {
    const parts = [], list = []; let at = 0
    for (const [name, data] of Object.entries(files)) {
        const title = Buffer.from(name), full = Buffer.from(data), packed = deflateRawSync(full), head = Buffer.alloc(30), entry = Buffer.alloc(46)
        head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(full.length, 22); head.writeUInt16LE(title.length, 26)
        entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(full.length, 24); entry.writeUInt16LE(title.length, 28); entry.writeUInt32LE(at, 42)
        parts.push(head, title, packed); list.push(entry, title); at += 30 + title.length + packed.length
    }
    const middle = Buffer.concat(list), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(middle.length, 12); end.writeUInt32LE(at, 16)
    return Buffer.concat([...parts, middle, end])
}
export const pack = (w, id, change = {}, extra = {}) => {
    const file = (path, data, more) => { w.put(`/cdn/${path}`, data); return { path, hashes: { sha1: sha(data), sha512: sha(data, 'sha512') }, downloads: [`${w.base}/cdn/${path}`], fileSize: data.length, ...more } }
    const index = { formatVersion: 1, game: 'minecraft', name: 'Sample pack', dependencies: { minecraft: '26.4.1', 'fabric-loader': '0.20.1' }, files: [file('mods/one.jar', 'mod one'), file('mods/server.jar', 'server only', { env: { client: 'unsupported', server: 'required' } })], ...change }
    const data = zip({ 'modrinth.index.json': JSON.stringify(index), 'overrides/config/a.txt': 'both', 'client-overrides/config/a.txt': 'client', 'overrides/options.txt': 'fov:1', ...extra })
    w.put(`/cdn/${id}.mrpack`, data)
    w.put(`/mods/project/${id}/version`, [{ id: 'v', project_id: id, version_type: 'release', loaders: ['fabric'], files: [{ primary: true, filename: `${id}.mrpack`, url: `${w.base}/cdn/${id}.mrpack`, size: data.length, hashes: { sha512: sha(data, 'sha512') } }] }])
}

/* ---- the panel ---- */
export const server = (id, more = {}) => ({ object: 'server', attributes: { identifier: id, name: `Server ${id}`, node: 'one', status: null, is_suspended: false, limits: { memory: 4096, disk: 20480, cpu: 200 }, egg_features: ['eula', 'java_version'], invocation: 'java -jar server.jar', relationships: { allocations: { data: [{ attributes: { ip: '10.0.0.1', ip_alias: null, port: 1, is_default: false } }, { attributes: { ip: '10.0.0.1', ip_alias: 'mc.example.com', port: 25565, is_default: true } }] } }, ...more } })
const site = async answer => {
    const asked = [], all = listen(async (q, r) => {
        let body = ''; for await (const x of q) body += x
        const url = new URL(q.url, 'http://x'), page = (title, inside = '') => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(`<!doctype html><title>${title}</title><style>html{color-scheme:light dark}body{font:16px sans-serif;margin:3rem}</style><h1>${title}</h1>${inside}`) }
        asked.push({ method: q.method, path: url.pathname, body })
        answer({ q, r, url, body, page, json: (code, data) => { r.statusCode = code; r.setHeader('content-type', 'application/json'); r.end(data === null ? '' : JSON.stringify(data)) }, go: (to, cookies = []) => { r.statusCode = 302; r.setHeader('location', to); if (cookies.length) r.setHeader('set-cookie', cookies); r.end() } })
    })
    await new Promise(go => all.listen(0, '127.0.0.1', go))
    return { base: `http://127.0.0.1:${all.address().port}`, asked, close: () => { all.closeAllConnections(); all.close() } }
}
/* Like the real one: a session cookie after the sign-in, and a key from another cookie that every change has to bring along.
   The sign-in with the account of the website works as in the theme: the way out is written into a cookie that only the way
   back can see, and that a browser sends only when the whole page comes from there. */
/* Like Google: it only sends the browser back. And like the two additions in the folder `server`: the port of the launcher stands
   in front of the state, and a browser without the cookie of that sign-in is sent on to it. `ready.on` says whether they are there */
export const google = async () => site(({ url, page }) => page('Sign in with Google', `<p>${url.searchParams.get('client_id')}</p>`))
const LONG = 'a'.repeat(40)
const outTo = (at, back, port, ready) => { const state = (ready.on && port ? `L${port}.` : '') + LONG; return { state, url: `${at}/o/oauth2/v2/auth?${new URLSearchParams({ client_id: 'google-1', redirect_uri: back, response_type: 'code', state })}` } }
const cameBack = ({ url, cookies, name, ready, go, yes, no }) => {
    const state = url.searchParams.get('state') ?? '', port = /^L(\d{4,5})\.a{40}$/.exec(state)?.[1]
    if (cookies.split('; ').includes(`${name}=${state}`)) return url.searchParams.get('code') === 'code-g' ? yes() : no()
    return ready.on && port ? go(`http://127.0.0.1:${port}/${url.search}`) : no()
}
export const panel = async ({ address, shop = () => '', google = () => 'https://google.example' }) => {
    const power = { abcd0001: 'offline' }, [name, port] = address.split(':'), ready = { on: true }
    const made = { power, ready, ...await site(({ q, r, url, body, page, json, go }) => {
        const cookies = q.headers.cookie ?? '', inside = /\bsession=yes\b/.test(cookies), id = /^\/api\/client\/servers\/(\w+)\//.exec(url.pathname)?.[1]
        if (url.pathname === '/auth/login') return q.method === 'POST' ? go('/', ['session=yes; Path=/; HttpOnly', 'XSRF-TOKEN=a%3Db; Path=/']) : page('Sign in to the panel', `<form method="post"><button>Sign in</button></form>\n<script>\nwindow.SiteConfiguration = ${JSON.stringify({ name: 'x', social: { on: true, ...ready.on && { launcher: true }, providers: [{ id: 'google', name: 'Google', icon: 'M1 1h2z' }, { id: 'discord', name: 'Discord', icon: '"><b>' }, { id: 'paymenter', name: 'Radhey Host', icon: 'M5 8h14l1 13H4z' }] } })};\n</script>`)
        if (url.pathname === '/sanctum/csrf-cookie') { r.statusCode = 204; r.setHeader('set-cookie', 'XSRF-TOKEN=a%3Db; Path=/; SameSite=Lax'); return r.end() }
        if (url.pathname === '/auth/social/paymenter') {
            if (q.method !== 'POST' || q.headers['x-xsrf-token'] !== 'a=b') return json(419, { errors: [{ detail: 'CSRF' }] })
            r.setHeader('set-cookie', 'social_flow=state-1; Path=/auth/social; HttpOnly; SameSite=Lax')
            return json(200, { url: `${shop()}/oauth/authorize?${new URLSearchParams({ redirect_uri: `${made.base}/auth/social/paymenter/callback`, state: 'state-1' })}` })
        }
        if (['/auth/social/google', '/api/client/account/social/google'].includes(url.pathname) && q.method === 'POST') {
            if (q.headers['x-xsrf-token'] !== 'a=b') return json(419, { errors: [{ detail: 'CSRF' }] })
            const way = outTo(google(), `${made.base}/auth/social/google/callback`, JSON.parse(body || '{}').launcher, ready)
            r.setHeader('set-cookie', `social_flow=${way.state}; Path=/auth/social; HttpOnly; SameSite=Lax`)
            return json(200, { url: way.url })
        }
        if (url.pathname === '/auth/social/google/callback') return cameBack({ url, cookies, name: 'social_flow', ready, go, yes: () => go(inside ? '/account/connections' : '/', ['session=yes; Path=/; HttpOnly; SameSite=Lax']), no: () => go('/auth/login?failed') })
        if (url.pathname === '/auth/social/discord') return json(400, { errors: [{ detail: 'This way to sign in is switched off.' }] })
        if (url.pathname === '/auth/social/paymenter/callback') return cookies.includes('social_flow=state-1') && url.searchParams.get('state') === 'state-1' && url.searchParams.get('code') === 'code-1' ? go('/', ['session=yes; Path=/; HttpOnly; SameSite=Lax']) : go('/auth/login?failed')
        if (!inside) return url.pathname.startsWith('/api/') ? json(401, { errors: [{ detail: 'Unauthenticated.' }] }) : go('/auth/login')
        if (url.pathname === '/api/client/account') return json(200, { attributes: { username: 'sample-player' } })
        if (url.pathname === '/api/client/account/social') return json(200, { data: [{ id: 'paymenter', name: 'Radhey Host', account: 'Sample' }, { id: 'discord', name: 'Discord', account: null }] })
        if (url.pathname === '/api/client') return json(200, { data: [server('abcd0001', { name: 'Sample SMP', relationships: { allocations: { data: [{ attributes: { ip: name, ip_alias: null, port: Number(port), is_default: true } }] } }, game: 'minecraft', server_owner: true, sftp_details: { ip: '127.0.0.1', port: 2022 }, addons: ['plugins', 'worlds', 'versions', 'properties'], timer: { ends_at: new Date(Date.now() + 1.9 * 864e5).toISOString(), soon_days: 3, suspended: false } }), server('abcd0002', { name: 'Sample bot', is_suspended: true, egg_features: [], invocation: 'node .' })], meta: { pagination: { total_pages: 1 } } })
        if (id && url.pathname.endsWith('/resources')) return json(200, { attributes: { current_state: power[id], resources: { memory_bytes: 1610612736, cpu_absolute: 38, disk_bytes: 5368709120, uptime: 1 } } })
        if (id && url.pathname.endsWith('/power')) { if (q.headers['x-xsrf-token'] !== 'a=b') return json(419, { errors: [{ detail: 'CSRF' }] }); power[id] = { start: 'running', restart: 'running', stop: 'offline' }[JSON.parse(body).signal]; r.statusCode = 204; return r.end() }
        page(url.pathname === '/' ? 'Your panel' : `Panel ${url.pathname}`, '<p><a id="out" href="https://outside.example/page">A page of somebody else</a> <a id="tab" href="https://outside.example/tab" target="_blank">The same in a new tab</a></p>')
    }) }
    return made
}
/* Under another name than the panel, as in the real world: for the browser they are two sites */
export const website = async ({ google = () => 'https://google.example' } = {}) => { const ready = { on: true }, made = await shop(google, ready); return { ...made, ready, base: made.base.replace('127.0.0.1', 'localhost') } }
const shop = (google, ready) => site(({ q, r, url, page, go }) => {
    const at = url.pathname, cookies = q.headers.cookie ?? ''
    if (at === '/oauth/google') { const way = outTo(google(), `http://${q.headers.host}/oauth/google/callback`, url.searchParams.get('launcher'), ready); return go(way.url, [`shop_state=${way.state}; Path=/; HttpOnly; SameSite=Lax`]) }
    if (at === '/oauth/google/callback') return cameBack({ url, cookies, name: 'shop_state', ready, go, yes: () => go('/dashboard?in', ['shop_in=yes; Path=/; HttpOnly; SameSite=Lax']), no: () => go('/login?failed') })
    if (at === '/oauth/authorize') return q.method === 'POST' ? go(`${url.searchParams.get('redirect_uri')}?code=code-1&state=${url.searchParams.get('state')}`) : page('Let the panel in?', '<form method="post"><button>Allow</button></form>')
    if (at === '/blog/feed.xml') return r.end(`<rss><channel>${['A first article', 'A second article', 'A third article'].map((x, i) => `<item><title>${x}</title><link>/blog/${i + 1}</link><description>What it is about &amp; more</description><category>Minecraft</category><pubDate>Sun, 27 Dec 2026 00:00:00 +0530</pubDate></item>`).join('')}</channel></rss>`)
    if (at === '/contact') return page('Contact', `<aside class="of-bar" x-data="offerClock(${Date.now() + 3 * 864e5})"><p><b>New Year Offer:</b> <a href="/minecraft">20% off every plan</a></p><button x-on:click="copyText('NEWYEAR20')">NEWYEAR20</button></aside>`)
    if (at === '/minecraft') return page('Plans', `<a href="/products/minecraft-budget/budget-wood">Wood</a><script type="application/json" id="radhey-data">${JSON.stringify({ lines: { budget: { name: 'Budget', processor: 'Intel', draft: false, plans: [{ key: 'wood', name: 'Wood', memory: 2, for: 'A small world', price: '₹120', period: '/month' }, { key: 'none', name: 'No price' }] }, later: { name: 'Later', draft: true, plans: [{ key: 'x', name: 'X', price: '₹1' }] } } })}</script>`)
    page(at === '/dashboard' ? 'Your billing' : `Website ${at}`, `<p id="who">${cookies.includes('shop_in=yes') ? 'signed in' : 'signed out'}</p><a id="google" href="/oauth/google">Google</a> ` + '<button id="pay" onclick="window.open(\'about:blank\',\'pay\',\'width=420,height=500\')">Pay</button>')
})
