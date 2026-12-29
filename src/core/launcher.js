/* The launcher without its window: everything the screens can ask for. What only a desktop can do (open a browser, choose a
   folder, keep a key safe) comes in as `host`, so all of this also runs in the tests. */
import { EventEmitter } from 'node:events'
import { mkdir, stat } from 'node:fs/promises'
import { totalmem } from 'node:os'
import { join } from 'node:path'
import { Auth } from './auth.js'
import { LauncherError, cancelled, known, plain } from './errors.js'
import { inside, load, save } from './files.js'
import { download, missing } from './download.js'
import { Instances, memoryOf, versionName } from './instances.js'
import { Java } from './java.js'
import { commandLine, oldAssets, run, unpack } from './launch.js'
import { Mods } from './mods.js'
import { introduce } from './net.js'
import { Versions, system } from './versions.js'

const GUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const megabytes = Math.floor(totalmem() / 1048576)
const usualMemory = () => Math.max(1024, Math.min(4096, Math.floor(megabytes / 2 / 512) * 512))

export class Launcher extends EventEmitter {
    constructor({ home, folder, config = {}, version = '0.0.0', host, addresses = {}, sys = system() }) {
        super()
        Object.assign(this, { home, usualFolder: folder, config, version, host, addresses, system: sys })
        introduce(config.userAgent || 'java-edition-launcher')
        this.games = new Map(); this.job = null; this.signing = null; this.account = null
    }
    async begin() {
        this.settings = { look: 'dark', memory: usualMemory(), java: null, hide: false, current: null, folder: null, clientId: null, ...await load(join(this.home, 'settings.json'), {}) }
        const saved = await load(join(this.home, 'account.json'))
        if (saved?.id && saved.name) this.account = { ...saved, refresh: this.opened(saved.refresh), token: this.opened(saved.token) }
        if (this.account && !this.account.refresh) this.account = null
        await this.use(this.settings.folder ?? this.usualFolder).catch(async () => { this.settings.folder = null; await this.use(this.usualFolder) })
        return this
    }
    async use(folder) {
        await mkdir(join(folder, 'instances'), { recursive: true })
        this.folder = folder
        this.versions = new Versions(folder, this.system, this.addresses.versions)
        this.java = new Java(folder, this.system, this.addresses.java)
        this.instances = new Instances(folder)
        this.mods = new Mods(this.addresses.mods, this.addresses.modFiles)
        this.complete = await load(join(folder, 'versions', 'complete.json'), {})
        await this.instances.read()
    }
    get clientId() { return this.config.clientId || this.settings.clientId || '' }
    opened(value) { try { return value ? this.host.open(value) : null } catch { return null } }
    mark(one) { return `${one.version}${one.loader ? `|fabric ${one.loader.version}` : ''}` }

    /* What the screens get to see. No key is in it. */
    state() {
        const { look, memory, java, hide, current } = this.settings
        return {
            app: { version: this.version, clientId: !!this.clientId, ownId: !this.config.clientId, memory: megabytes, folder: this.folder, platform: process.platform },
            settings: { look, memory, java, hide, current },
            account: this.account && { name: this.account.name, skin: this.account.skin, offline: !!this.account.offline },
            signIn: this.signing?.shown ?? null, job: this.job?.shown ?? null, running: [...this.games.keys()],
            instances: this.instances.list().map(one => ({ ...one, ready: !!this.complete[this.mark(one)] })),
        }
    }
    tell() { this.emit('state', this.state()) }

    /* ---- settings ---- */
    async set(patch) {
        const next = { ...this.settings }
        if ('look' in patch) { if (!['dark', 'light', 'system'].includes(patch.look)) throw new LauncherError('BAD_INPUT', 'look'); next.look = patch.look }
        if ('memory' in patch) next.memory = memoryOf(patch.memory)
        if ('hide' in patch) next.hide = !!patch.hide
        if ('current' in patch) next.current = this.instances.get(patch.current).id
        if ('java' in patch) { if (patch.java !== null) throw new LauncherError('BAD_INPUT', 'java'); next.java = null }
        await this.store(next)
        return true
    }
    async store(next) { await save(join(this.home, 'settings.json'), next); this.settings = next; this.tell() }
    async setClientId(id) {
        const clean = id === null ? null : String(id ?? '').trim().toLowerCase()
        if (clean !== null && !GUID.test(clean)) throw new LauncherError('BAD_CLIENT_ID')
        await this.store({ ...this.settings, clientId: clean })
        return true
    }
    async pickJava() {
        const path = await this.host.pickJava()
        if (!path) return false
        await this.java.own(path)
        await this.store({ ...this.settings, java: path })
        return true
    }
    async pickFolder() {
        this.free()
        const path = await this.host.pickFolder(this.folder)
        if (!path || path === this.folder) return false
        const before = this.folder
        try { await this.use(path); await save(join(path, '.radhey-launcher'), 'Radhey Launcher keeps its files here.\n') }
        catch (error) { await this.use(before); throw error }
        await this.store({ ...this.settings, folder: path, current: null })
        return true
    }

    /* ---- account ---- */
    async signIn(way = 'browser') {
        if (!this.clientId) throw new LauncherError('NO_CLIENT_ID')
        this.cancelSignIn()
        const stop = new AbortController()
        const mine = this.signing = { stop, shown: { step: way === 'code' ? 'wait' : 'browser' } }
        const show = shown => { if (this.signing === mine) { mine.shown = shown; this.tell() } }
        this.tell()
        try {
            const auth = new Auth(this.clientId, this.addresses.auth)
            const microsoft = way === 'code' ? await auth.code({ signal: stop.signal, show: x => show({ step: 'code', ...x }) }) : await auth.browser({ signal: stop.signal, open: url => this.host.browse(url) })
            show({ step: 'wait' })
            this.host.front?.()
            const player = await auth.player(microsoft.access_token, stop.signal)
            await this.keep(player, microsoft.refresh_token)
        } catch (error) { throw stop.signal.aborted ? cancelled() : error }
        finally { if (this.signing === mine) this.signing = null; this.tell() }
        return true
    }
    cancelSignIn() { this.signing?.stop.abort(); this.signing = null; this.tell(); return true }
    openCodePage() { const one = this.signing?.shown; if (one?.step !== 'code') return false; this.host.copy(one.code); this.host.browse(one.address); return true }
    async keep(player, refresh) {
        this.account = { ...player, refresh, offline: false }
        const { id, name, skin, expires, token } = player
        if (this.host.safe()) await save(join(this.home, 'account.json'), { id, name, skin, expires, token: this.host.close(token), refresh: this.host.close(refresh) })
        else { await save(join(this.home, 'account.json'), {}); this.emit('problem', plain(new LauncherError('KEYS_UNSAFE'))) }
    }
    async signOut() { this.cancelSignIn(); await save(join(this.home, 'account.json'), {}); this.account = null; this.tell(); return true }
    /* A fresh key when the old one ends soon. Without internet a player whose purchase was checked before may still play alone. */
    async ready(signal) {
        if (!this.account) throw new LauncherError('NOT_SIGNED_IN')
        if (!this.account.offline && this.account.token && this.account.expires - Date.now() > 36e5) return this.account
        try {
            const auth = new Auth(this.clientId, this.addresses.auth)
            const microsoft = await auth.again(this.account.refresh, signal)
            await this.keep(await auth.player(microsoft.access_token, signal), microsoft.refresh_token ?? this.account.refresh)
        } catch (error) {
            // No internet, or the servers of Microsoft or Minecraft are down
            if (error.code === 'OFFLINE' || error.code === 'SERVER_DOWN') { this.account.offline = true; this.tell(); return { ...this.account, token: this.account.token || 'offline' } }
            if (['SIGN_IN_AGAIN', 'NOT_OWNED', 'NO_PROFILE', 'XBOX_BANNED', 'XBOX_CHILD'].includes(error.code)) await this.signOut()
            throw error
        }
        this.tell()
        return this.account
    }
    /* Online or offline is found out by itself: at the start, when the network of the computer comes or goes, and every minute while offline */
    async look() {
        if (!this.account || this.job || this.signing || this.looking) return false
        if (this.host.online?.() === false) { if (!this.account.offline) { this.account.offline = true; this.tell() } return false }
        const mine = this.looking = new AbortController()
        try { await this.ready(mine.signal) }
        catch (error) { if (!mine.signal.aborted && error.code !== 'CANCELLED') this.emit('problem', plain(error)) }
        finally { if (this.looking === mine) this.looking = null }
        return !this.account?.offline
    }
    attend() { this.look(); this.watch = setInterval(() => { if (this.account?.offline) this.look() }, 60000); this.watch.unref?.() }

    /* ---- versions and instances ---- */
    async list() { const { latest, versions } = await this.versions.list(); return { latest, versions: versions.map(({ id, type }) => ({ id, type })) } }
    fabric(id) { return this.versions.fabric(versionName(id)) }
    async create(wish) { const one = await this.instances.create(wish ?? {}); await this.store({ ...this.settings, current: one.id }); return { id: one.id } }
    async change(id, patch = {}) { this.idle(id); await this.instances.change(id, Object.fromEntries(['name', 'version', 'loader', 'memory'].filter(x => patch[x] !== undefined).map(x => [x, patch[x]]))); this.tell(); return true }
    async remove(id) {
        this.idle(id)
        await this.host.trash(this.instances.folder(id))
        await this.instances.read()
        await this.store({ ...this.settings, current: this.settings.current === id ? null : this.settings.current })
        return true
    }
    async openFolder(id) { return this.host.show(id ? this.instances.game(id) : this.folder) }
    async openLog(id) {
        const own = this.instances.log(id), theirs = inside(this.instances.game(id), 'logs', 'latest.log')
        const [a, b] = await Promise.all([own, theirs].map(x => stat(x).catch(() => null)))
        if (!a && !b) return false
        // The game writes its own log only once it runs; when it fails before that, ours has the reason
        return this.host.show(b && (!a || b.mtimeMs > a.birthtimeMs) && b.mtimeMs >= (this.instances.get(id).played ?? 0) ? theirs : own)
    }

    /* ---- jobs: one at a time ---- */
    free() { if (this.job) throw new LauncherError('BUSY') }
    idle(id) { this.instances.get(id); if (this.games.has(id)) throw new LauncherError('RUNNING'); if (this.job?.shown.instance === id) throw new LauncherError('BUSY') }
    async work(kind, instance, run) {
        this.free()
        const stop = new AbortController()
        const job = this.job = { stop, shown: { kind, instance, phase: 'check', done: 0, total: 0, speed: 0 } }
        const step = phase => { job.shown = { kind, instance, phase, done: 0, total: 0, speed: 0 }; this.tell(); return now => { Object.assign(job.shown, now); this.emit('progress', job.shown) } }
        try { return await run({ signal: stop.signal, step }) }
        catch (error) { throw stop.signal.aborted ? cancelled() : known(error) }
        finally { this.job = null; this.tell() }
    }
    cancel() { this.job?.stop.abort(); return true }

    /* All files of an instance, checked and, where needed, downloaded */
    async prepare(one, { signal, step, deep = false }) {
        step('check')
        const version = one.loader ? await this.versions.withFabric(one.version, one.loader.version, signal) : await this.versions.version(one.version, signal)
        // The Java first: it is the smallest part, and without it the rest is of no use
        const program = await this.java.ready(version, { signal, deep, own: this.settings.java, progress: step('java') })
        step('check')
        const files = this.versions.files(version, one.version)
        const fetch = async (list, phase, more) => {
            const need = await missing(list, { signal, deep })
            if (need.length) delete this.complete[this.mark(one)]
            await download(need, { root: this.folder, signal, progress: step(phase), ...more })
        }
        await fetch(files.files, 'game')
        const assets = await this.versions.assets(version, signal)
        await fetch(assets.list, 'assets', { parallel: 32 })
        this.complete[this.mark(one)] = Date.now()
        await save(join(this.folder, 'versions', 'complete.json'), this.complete)
        return { version, program, files, assets }
    }
    repair(id) { this.idle(id); const one = this.instances.get(id); return this.work('repair', id, async job => { delete this.complete[this.mark(one)]; await this.prepare(one, { ...job, deep: true }); return true }) }

    play(id) {
        this.idle(id)
        const one = this.instances.get(id)
        return this.work('play', id, async ({ signal, step }) => {
            step('check')
            this.looking?.abort(); this.looking = null
            const account = await this.ready(signal)
            this.versions.offline = !!account.offline
            const { version, program, files, assets } = await this.prepare(one, { signal, step })
            step('start')
            await this.start(one, { version, program, files, assets, account })
            return true
        })
    }
    async start(one, { version, program, files, assets, account, features }) {
        const gameDir = this.instances.game(one.id)
        const natives = inside(this.instances.folder(one.id), 'natives')
        await unpack(natives, files.natives, version, this.system)
        const args = commandLine({
            version, name: one.version, sys: this.system, account: { ...account, clientId: this.clientId }, memory: one.memory ?? this.settings.memory, classpath: files.classpath, log: files.log, natives, gameDir, features,
            assetsDir: join(this.folder, 'assets'), libraries: join(this.folder, 'libraries'), assets: { id: assets.id, legacyDir: await oldAssets(assets, this.folder, gameDir) }, launcher: { name: 'radhey-launcher', version: this.version },
        })
        const game = { stopped: false }
        const child = await run(program, args, { cwd: gameDir, log: this.instances.log(one.id), secret: account.token?.length > 20 ? account.token : null, ended: async ({ code, little }) => {
            this.games.delete(one.id)
            const crashed = !game.stopped && code !== 0
            await this.instances.change(one.id, { crashed }).catch(() => {})
            if (crashed) this.emit('problem', plain(new LauncherError(little ? 'GAME_KILLED' : 'GAME_CRASHED')))
            this.tell()
            this.emit('ended', { id: one.id, crashed })
        } })
        game.child = child
        this.games.set(one.id, game)
        await this.instances.change(one.id, { played: Date.now(), crashed: false })
        await this.store({ ...this.settings, current: one.id })
        this.emit('started', { id: one.id })
    }
    stop(id) { const game = this.games.get(id); if (!game) return false; game.stopped = true; game.child.kill(); return true }

    /* ---- mods ---- */
    withFabric(id) { const one = this.instances.get(id); if (!one.loader) throw new LauncherError('BAD_INPUT', 'This instance has no Fabric'); return one }
    listMods(id) { this.withFabric(id); return this.mods.list(this.instances.folder(id)) }
    findMods(id, words, from) { return this.mods.find({ version: this.withFabric(id).version, words, from }) }
    addMod(id, project) { this.idle(id); const one = this.withFabric(id); return this.work('mods', id, async ({ signal, step }) => this.mods.add(this.instances.folder(id), project, one.version, { signal, progress: step('mods') })) }
    turnMod(id, file, on) { this.idle(id); return this.mods.turn(this.instances.folder(id), file, !!on) }
    removeMod(id, file) { this.idle(id); return this.mods.remove(this.instances.folder(id), file) }
}

/* What the screens may call, and nothing else */
export const CALLS = {
    state: x => x.state(), settings: (x, patch) => x.set(patch ?? {}), setClientId: (x, id) => x.setClientId(id), pickJava: x => x.pickJava(), pickFolder: x => x.pickFolder(),
    signIn: (x, way) => x.signIn(way), cancelSignIn: x => x.cancelSignIn(), openCodePage: x => x.openCodePage(), signOut: x => x.signOut(), look: x => x.look(),
    versions: x => x.list(), fabric: (x, id) => x.fabric(id), create: (x, wish) => x.create(wish), change: (x, id, patch) => x.change(id, patch), remove: (x, id) => x.remove(id),
    openFolder: (x, id) => x.openFolder(id), openLog: (x, id) => x.openLog(id), openLicences: x => x.host.licences(), windowColours: (x, look) => x.host.colours(look),
    play: (x, id) => x.play(id), stop: (x, id) => x.stop(id), repair: (x, id) => x.repair(id), cancel: x => x.cancel(),
    mods: (x, id) => x.listMods(id), findMods: (x, id, words, from) => x.findMods(id, words, from), addMod: (x, id, project) => x.addMod(id, project), switchMod: (x, id, file, on) => x.turnMod(id, file, on), removeMod: (x, id, file) => x.removeMod(id, file),
}
