/* The Importer: a server that runs somewhere else is copied to this computer over SFTP. The other side is only read. Its key
   is shown before anything is sent, and the password lives in memory until the connection ends: it is never written down. */
import { createHash, randomBytes } from 'node:crypto'
import { mkdir, rm, stat } from 'node:fs/promises'
import { dirname, join, posix } from 'node:path'
import ssh2 from 'ssh2'
import { LauncherError, cancelled } from './errors.js'
import { free, inside, load, save } from './files.js'

const NAME = /^[^\\/:*?"<>|\p{Cc}]{1,200}$/u
/* What every server makes anew by itself, and what only takes time */
export const NOT_NEEDED = ['libraries', 'versions', 'cache', 'logs', 'crash-reports', 'bundler', '.fabric', '.quilt', '.mixin.out', 'backups', '.cache', '.config', '.local']
const MARKS = [['libraries/net/neoforged/neoforge', 'neoforge'], ['libraries/net/minecraftforge/forge', 'forge'], ['.quilt', 'quilt'], ['.fabric', 'fabric']]
const promise = run => new Promise((yes, no) => run((error, out) => error ? no(error) : yes(out)))
const words = error => {
    const text = String(error?.message ?? error)
    if (error instanceof LauncherError) return error
    if (error?.level === 'client-authentication') return new LauncherError('SFTP_LOGIN')
    if (['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'ECONNRESET'].includes(error?.code) || error?.level === 'client-timeout' || error?.level === 'client-socket') return new LauncherError('SFTP_OFF', text)
    if (error?.code === 3) return new LauncherError('SFTP_REFUSED', text)
    return new LauncherError('SFTP_BROKEN', text)
}
/* host, host:port, sftp://name@host:port */
export const placeOf = (address, user) => {
    const found = /^(?:sftp:\/\/)?(?:([^@\s/]{1,120})@)?([a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?)(?::(\d{1,5}))?\/?$/i.exec(String(address ?? '').trim()), port = Number(found?.[3] ?? 2022), name = String(user || found?.[1] || '').trim()
    if (!found || port < 1 || port > 65535) throw new LauncherError('SFTP_ADDRESS')
    if (!name || name.length > 120) throw new LauncherError('SFTP_LOGIN')
    return { host: found[2].toLowerCase(), port, username: name }
}

export class Importer {
    constructor(launcher) { this.x = launcher; this.open = new Map() }
    get home() { return join(this.x.folder, 'imports') }
    /* What was left behind by a launcher that was closed in between */
    async tidy() { await rm(this.home, { recursive: true, force: true }).catch(() => {}) }
    close(token) { const one = this.open.get(token); this.open.delete(token); one?.client.end(); return true }
    closeAll() { for (const token of [...this.open.keys()]) this.close(token) }
    at(token) { const one = this.open.get(token); if (!one || one.gone) throw new LauncherError('SFTP_GONE'); return one }

    async connect({ address, user, password, trust } = {}) {
        const place = placeOf(address, user), book = join(this.x.home, 'sftp-keys.json'), known = await load(book, {}), key = `${place.host}:${place.port}`
        if (typeof password !== 'string' || !password) throw new LauncherError('SFTP_LOGIN')
        const client = new ssh2.Client()
        let seen = null, stopped = null
        const check = raw => {
            seen = `SHA256:${createHash('sha256').update(raw).digest('base64').replace(/=+$/, '')}`
            // The password goes out only after this said yes
            if (seen === known[key] || seen === trust) return true
            stopped = new LauncherError(known[key] ? 'SFTP_CHANGED' : 'SFTP_KEY', seen)
            return false
        }
        try {
            await new Promise((yes, no) => { client.once('ready', yes); client.once('error', error => no(stopped ?? error)); client.once('close', () => no(stopped ?? new LauncherError('SFTP_BROKEN', 'The connection was closed'))); client.connect({ ...place, password, hostVerifier: check, readyTimeout: 20000, keepaliveInterval: 15000 }) })
            const sftp = await promise(done => client.sftp(done))
            if (known[key] !== seen) await save(book, { ...known, [key]: seen })
            // One connection at a time is enough
            this.closeAll()
            const token = randomBytes(8).toString('hex'), one = { client, sftp, host: place.host }
            client.on('error', () => {}); client.once('close', () => { one.gone = true; this.open.delete(token) })
            this.open.set(token, one)
            return { token, host: place.host, ...await this.list(token, await this.start(sftp)) }
        } catch (error) { client.on('error', () => {}); client.end(); throw words(error) }
    }
    /* Most hosts put the server right where the sign-in ends; some have a folder in between */
    async start(sftp) {
        const home = await promise(done => sftp.realpath('.', done)).catch(() => '/')
        for (const way of [home, ...['server', 'minecraft', 'data', 'container'].map(x => posix.join(home, x))]) if (await promise(done => sftp.stat(posix.join(way, 'server.properties'), done)).then(() => true, () => false)) return way
        return home
    }
    async read(sftp, way) { return (await promise(done => sftp.readdir(way, done))).filter(x => NAME.test(x.filename) && x.filename !== '.' && x.filename !== '..').map(({ filename: name, attrs }) => ({ name, folder: attrs.isDirectory(), file: attrs.isFile(), size: attrs.isFile() ? Number(attrs.size) : null })).filter(x => x.folder || x.file) }
    async list(token, way) {
        const { sftp } = this.at(token), at = posix.normalize(`/${String(way ?? '/')}`)
        try {
            const all = await this.read(sftp, at)
            return { way: at, server: all.some(x => ['server.properties', 'velocity.toml', 'eula.txt'].includes(x.name)), files: all.map(({ file, ...x }) => ({ ...x, needed: !NOT_NEEDED.includes(x.name.toLowerCase()) && !/\.(log|gz)$/i.test(x.name) })).sort((a, b) => b.folder - a.folder || a.name.localeCompare(b.name)).slice(0, 1000) }
        } catch (error) { throw words(error) }
    }
    /* Copies the chosen files and folders of one folder. What comes back is the same as a folder chosen on this computer */
    take(token, way, names) {
        const one = this.at(token), { sftp } = one, from = posix.normalize(`/${way}`)
        if (!Array.isArray(names) || !names.length || names.some(x => !NAME.test(x ?? '') || x === '..' || x === '.')) throw new LauncherError('BAD_INPUT', 'files')
        return this.x.work('host', null, async ({ signal, step }) => {
            step('look-far')
            const files = [], left = [], wanted = new Set(names), to = join(this.home, randomBytes(6).toString('hex'))
            // Whoever chooses anew does not need what was copied before
            if (this.copy) await this.used(this.copy)
            this.copy = to
            const walk = async (at, deep) => {
                if (signal.aborted) throw cancelled()
                if (files.length > 300000 || deep > 40) throw new LauncherError('SFTP_BROKEN', 'Too many files')
                for (const x of await this.read(sftp, posix.join(from, at))) {
                    if (!at && !wanted.has(x.name)) continue
                    const next = at ? `${at}/${x.name}` : x.name
                    if (x.folder) await walk(next, deep + 1); else if (x.name !== 'session.lock') files.push({ way: next, size: x.size })
                }
            }
            const stop = () => { try { one.client.end() } catch { /* it is gone already */ } }
            signal.addEventListener('abort', stop, { once: true })
            try {
                await walk('', 0)
                const total = files.reduce((sum, x) => sum + x.size, 0), room = await free(this.x.folder), progress = step('copy-far')
                // Once here, and once more in the folder of the new server
                if (room < total * 2 + 2e8) throw new LauncherError('DISK_FULL', { need: total * 2, free: room })
                await mkdir(to, { recursive: true })
                const marks = [[Date.now(), 0]]
                let done = 0, told = 0, next = 0
                const count = bytes => { done += bytes; const now = Date.now(); if (now - told < 250) return; told = now; marks.push([now, done]); while (marks.length > 2 && now - marks[0][0] > 5000) marks.shift(); const time = now - marks[0][0]; progress({ done, total: Math.max(total, done), speed: time > 800 ? (done - marks[0][1]) / time * 1000 : 0 }) }
                progress({ done: 0, total, speed: 0 })
                await Promise.all(Array.from({ length: 6 }, async () => {
                    while (next < files.length) {
                        const file = files[next++], path = inside(to, file.way)
                        await mkdir(dirname(path), { recursive: true })
                        for (let i = 1; ; i++) {
                            if (signal.aborted) throw cancelled()
                            let own = 0
                            try {
                                await promise(end => sftp.fastGet(posix.join(from, file.way), path, { concurrency: 16, step: (all, part) => { own += part; count(part) } }, end))
                                if ((await stat(path)).size >= file.size) break
                                // A server that still runs may make a file shorter. What came is what is there now
                                if (i > 1) break
                            } catch (error) {
                                if (one.gone || signal.aborted) throw signal.aborted ? cancelled() : new LauncherError('SFTP_GONE')
                                // A file that nobody may read, or that is gone by now, does not stop the rest
                                if (i > 1) { left.push(file.way); await rm(path, { force: true }); break }
                            }
                            count(-own)
                        }
                    }
                }))
                step('look-far')
                const found = await this.x.hosting.look(to)
                // What tells the software of a server with mods may lie in a folder that was left out
                if (found.kind === 'vanilla') for (const [mark, kind] of MARKS) if (await promise(done => sftp.stat(posix.join(from, mark), done)).then(() => true, () => false)) { found.kind = kind; break }
                return { ...this.x.hosting.remember(to, { found }), name: one.host, files: files.length - left.length, size: total, left: left.slice(0, 50) }
            } catch (error) { await rm(to, { recursive: true, force: true }).catch(() => {}); throw signal.aborted ? cancelled() : words(error) }
            finally { signal.removeEventListener('abort', stop) }
        }, { name: one.host })
    }
    /* The server has its copy now */
    async used(path) { if (path?.startsWith(this.home)) await rm(path, { recursive: true, force: true }).catch(() => {}) }
}
export const FAR = { open: (x, wish) => x.importer.connect(wish ?? {}), list: (x, token, way) => x.importer.list(token, way), take: (x, token, way, names) => x.importer.take(token, way, names), close: (x, token) => x.importer.close(token) }
