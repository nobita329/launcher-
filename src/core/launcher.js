/* The launcher without its window: everything the screens can ask for. What only a desktop can do (open a browser, choose a
   folder, keep a key safe) comes in as `host`, so all of this also runs in the tests. */
import { EventEmitter } from 'node:events'
import { mkdir, readdir, rm, stat } from 'node:fs/promises'
import { totalmem } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { Auth } from './auth.js'
import { door } from './door.js'
import { LauncherError, cancelled, known, plain } from './errors.js'
import { inside, load, save } from './files.js'
import { download, missing } from './download.js'
import { Instances, memoryOf, versionName } from './instances.js'
import { Java } from './java.js'
import { commandLine, goesStraight, oldAssets, run, unpack } from './launch.js'
import { Mods } from './mods.js'
import { introduce } from './net.js'
import { Hosting } from './hosting.js'
import { KIT, Kit } from './kit.js'
import { News } from './news.js'
import { Packs } from './packs.js'
import { OUTSIDE, Panel } from './panel.js'
import { Servers, addressOf, ping, target } from './servers.js'
import { FAR, Importer } from './sftp.js'
import { Skins } from './skins.js'
import { examine, gather } from './doctor.js'
import { Versions, system } from './versions.js'
import * as worlds from './worlds.js'

const GOOGLE = 'https://accounts.google.com/'
const megabytes = Math.floor(totalmem() / 1048576)
const usualMemory = () => Math.max(1024, Math.min(4096, Math.floor(megabytes / 2 / 512) * 512))

export class Launcher extends EventEmitter {
    constructor({ home, folder, config = {}, version = '0.0.0', host, addresses = {}, sys = system(), official = null, packed = null }) {
        super()
        Object.assign(this, { home, usualFolder: folder, config, version, host, addresses, system: sys, official, packed })
        introduce(config.userAgent || 'java-edition-launcher')
        this.games = new Map(); this.job = null; this.signing = null; this.handing = null; this.account = null
        this.servers = new Servers(home)
        this.panel = new Panel((path, options) => host.panel(path, options))
        this.news = new News(config.website || 'https://radheyhost.in')
        this.hosting = new Hosting(this)
        this.kit = new Kit(this.hosting)
        this.importer = new Importer(this)
        this.skins = new Skins(home, addresses.auth)
        for (const name of ['host', 'console', 'up', 'down', 'problem']) this.hosting.on(name, data => this.emit(name, data))
    }
    async begin() {
        this.settings = { look: 'dark', memory: usualMemory(), java: null, hide: false, current: null, folder: null, awake: false, behind: 'ask', ...await load(join(this.home, 'settings.json'), {}) }
        const saved = await load(join(this.home, 'account.json'))
        if (saved?.id && saved.name) this.account = { ...saved, refresh: this.opened(saved.refresh), token: this.opened(saved.token) }
        if (this.account && !this.account.refresh) this.account = null
        await this.use(this.settings.folder ?? this.usualFolder).catch(async () => { this.settings.folder = null; await this.use(this.usualFolder) })
        return this
    }
    async use(folder) {
        if (this.hosting.live.size) throw new LauncherError('HOST_ON')
        await mkdir(join(folder, 'instances'), { recursive: true })
        this.folder = folder
        this.versions = new Versions(folder, this.system, this.addresses.versions)
        this.java = new Java(folder, this.system, this.addresses.java, this.packed)
        this.instances = new Instances(folder)
        this.mods = new Mods(this.addresses.mods, this.addresses.modFiles)
        this.packs = new Packs(this.addresses.mods, this.addresses.modFiles)
        this.complete = await load(join(folder, 'versions', 'complete.json'), {})
        await this.instances.read()
        await this.hosting.read()
        this.importer.closeAll(); await this.importer.tidy()
    }
    get clientId() { return this.config.clientId || '' }
    opened(value) { try { return value ? this.host.open(value) : null } catch { return null } }
    mark(one) { return `${one.version}${one.loader ? `|fabric ${one.loader.version}` : ''}` }

    /* What the screens get to see. No key is in it. */
    state() {
        const { look, memory, java, hide, current, awake, behind } = this.settings
        return {
            app: { version: this.version, memory: megabytes, folder: this.folder, platform: process.platform },
            settings: { look, memory, java, hide, current, awake: !!awake, behind },
            account: this.account && { name: this.account.name, skin: this.account.skin, offline: !!this.account.offline },
            signIn: this.signing?.shown ?? null, google: this.handing?.name ?? null, job: this.job?.shown ?? null, running: [...this.games.keys()],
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
        // Start with the computer, and what happens to servers when the window is closed
        if ('awake' in patch) { this.host.login?.(!!patch.awake); next.awake = !!patch.awake }
        if ('behind' in patch) { if (!['ask', 'keep', 'stop'].includes(patch.behind)) throw new LauncherError('BAD_INPUT', 'behind'); next.behind = patch.behind }
        if ('current' in patch) next.current = this.instances.get(patch.current).id
        if ('java' in patch) { if (patch.java !== null) throw new LauncherError('BAD_INPUT', 'java'); next.java = null }
        await this.store(next)
        return true
    }
    async store(next) { await save(join(this.home, 'settings.json'), next); this.settings = next; this.tell() }
    async pickJava() {
        const path = await this.host.pickJava()
        if (!path) return false
        await this.java.own(path)
        await this.store({ ...this.settings, java: path })
        return true
    }
    async pickFolder() {
        this.free()
        if (this.hosting.live.size) throw new LauncherError('HOST_ON')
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
    /* The panel or billing with an account at Google, which lets nobody sign in inside another program. So its page opens in the
       browser of the player. From there the answer goes to our own site, which sends it on to the door of the launcher, because
       only the page in the launcher can finish what it began: the site keeps the other half in a cookie of that page. `more` is
       for somebody who is signed in to the panel and only connects the account. */
    async google(name, more = false) {
        if (!['panel', 'billing'].includes(name)) throw new LauncherError('BAD_INPUT', 'page')
        this.cancelGoogle()
        const stop = new AbortController(), mine = this.handing = { stop, name }, home = new URL(name === 'panel' ? this.config.panel : this.config.website), at = this.addresses.google ?? GOOGLE
        this.tell()
        let back = null
        try {
            const found = await door({ signal: stop.signal, limit: 9 * 60000, mine: x => !!back && x.get('state') === back.state, open: async port => {
                const url = name === 'panel' ? await this.panel.connect('google', port, more) : await this.host.sites().leads('billing', `/oauth/google?launcher=${port}`)
                const to = url?.startsWith(at) && URL.canParse(url) ? new URL(url) : null, state = to?.searchParams.get('state') ?? '', end = to?.searchParams.get('redirect_uri') ?? ''
                // Without the addition at the site the answer would end in the browser, and the launcher would wait for nothing
                if (!state.startsWith(`L${port}.`) || !URL.canParse(end) || new URL(end).origin !== home.origin) throw new LauncherError('GOOGLE_NOT_READY', { host: home.host })
                if (stop.signal.aborted) return
                back = { state, end }
                this.host.browse(to.href)
            } })
            this.host.front?.()
            if (!found.get('code')) throw new LauncherError('GOOGLE_REFUSED')
            const to = new URL(back.end)
            to.search = new URLSearchParams({ code: found.get('code'), state: back.state })
            this.host.sites().finish(name, to.href, more)
        } catch (error) { throw stop.signal.aborted ? cancelled() : known(error) }
        finally { if (this.handing === mine) this.handing = null; this.tell() }
        return true
    }
    cancelGoogle() { this.handing?.stop.abort(); return true }
    async panelConnect(id) { return OUTSIDE.includes(id) ? this.google('panel') : this.host.sites().connect(await this.panel.connect(id)) }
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
    async change(id, patch = {}) { this.idle(id); await this.instances.change(id, Object.fromEntries(['name', 'version', 'loader', 'memory', 'jvm'].filter(x => patch[x] !== undefined).map(x => [x, patch[x]]))); this.tell(); return true }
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
    async work(kind, instance, run, more = {}) {
        this.free()
        const stop = new AbortController()
        const job = this.job = { stop, shown: { kind, instance, ...more, phase: 'check', done: 0, total: 0, speed: 0 } }
        const step = phase => { job.shown = { kind, instance, ...more, phase, done: 0, total: 0, speed: 0 }; this.tell(); return now => { Object.assign(job.shown, now); this.emit('progress', job.shown) } }
        try { return await run({ signal: stop.signal, step }) }
        catch (error) { throw stop.signal.aborted ? cancelled() : known(error) }
        finally { this.job = null; this.tell(); if (more.server) this.hosting.tell() }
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

    /* With an address the game joins that server as soon as it has started */
    /* With an address the game goes straight to that server, with a world of worldsOf straight into it */
    play(id, address, token) {
        this.idle(id)
        const one = this.instances.get(id)
        const wish = address ? addressOf(address) : null, world = token ? basename(this.worldOf(id, token)) : null
        return this.work('play', id, async ({ signal, step }) => {
            step('check')
            this.looking?.abort(); this.looking = null
            const account = await this.ready(signal)
            this.versions.offline = !!account.offline
            const { version, program, files, assets } = await this.prepare(one, { signal, step })
            step('start')
            const server = wish && { address: wish.address, ...await target(wish) }
            await this.start(one, { version, program, files, assets, account, server, world })
            return true
        })
    }
    async start(one, { version, program, files, assets, account, server, world, features }) {
        const gameDir = this.instances.game(one.id)
        const natives = inside(this.instances.folder(one.id), 'natives')
        await unpack(natives, files.natives, version, this.system)
        const args = commandLine({
            version, name: one.version, sys: this.system, account: { ...account, clientId: this.clientId }, memory: one.memory ?? this.settings.memory, own: one.jvm, classpath: files.classpath, log: files.log, natives, gameDir, server, world, features,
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
    addMods(id, projects) { this.idle(id); const one = this.withFabric(id); return this.work('mods', id, async ({ signal, step }) => this.mods.addAll(this.instances.folder(id), projects, one.version, { signal, progress: step('mods') })) }
    turnMod(id, file, on) { this.idle(id); return this.mods.turn(this.instances.folder(id), file, !!on) }
    removeMod(id, file) { this.idle(id); return this.mods.remove(this.instances.folder(id), file) }
    modNews(id) { const one = this.withFabric(id); return this.mods.news(this.instances.folder(id), one.version) }
    /* A mod the player has as a file */
    async bringMod(id) { this.idle(id); this.withFabric(id); const path = await this.host.pickFile('jar'); return path ? this.mods.bring(this.instances.folder(id), path) : false }

    /* ---- worlds of the single player game ---- */
    async worldsOf(id) {
        const saves = join(this.instances.game(id), 'saves'), kept = join(this.instances.folder(id), 'backups'), backups = []
        for (const file of (await readdir(kept).catch(() => [])).filter(x => x.endsWith('.zip'))) { const info = await stat(join(kept, file)); backups.push({ file, size: info.size, time: info.mtimeMs }) }
        // Known as soon as the version was downloaded: can it open a world by itself, or does the player choose it in the game?
        const sheet = await load(this.versions.path('versions', this.instances.get(id).version, `${this.instances.get(id).version}.json`))
        return { straight: sheet ? goesStraight(sheet, 'singleplayer') : null, worlds: (await worlds.saves([{ from: this.instances.get(id).name, folder: saves }])).map(({ path, ...rest }) => ({ ...rest, token: this.hosting.remember(path).token })), backups: backups.sort((a, b) => b.time - a.time) }
    }
    /* The folder of a world that worldsOf has named, and only of this instance */
    worldOf(id, token) {
        const path = this.hosting.chosen(token)
        if (dirname(path) !== join(this.instances.game(id), 'saves')) throw new LauncherError('BAD_INPUT', 'world')
        return path
    }
    backupWorld(id, token) {
        this.idle(id)
        const path = this.worldOf(id, token), saves = dirname(path), d = new Date(), two = x => String(x).padStart(2, '0')
        const to = join(this.instances.folder(id), 'backups', `${basename(path)} ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}.zip`)
        return this.work('backup', id, async ({ signal, step }) => { await worlds.free(path); await worlds.hand(saves, basename(path), to, { signal, progress: step('backup') }); return true })
    }
    /* Comes back as another world next to the ones that are there, so nothing is written over */
    bringWorld(id, file) {
        this.idle(id)
        const from = inside(this.instances.folder(id), 'backups', String(file)), saves = join(this.instances.game(id), 'saves')
        return this.work('backup', id, async ({ signal, step }) => { step('world'); await mkdir(saves, { recursive: true }); return worlds.unpack(from, saves, `${basename(from).replace(/ \d{4}-\d\d-\d\d \d\d-\d\d-\d\d\.zip$|\.zip$/, '').slice(0, 50)} restored`, { signal }) })
    }

    /* ---- skins ---- */
    async addSkin(slim) { const path = await this.host.pickFile('skin'); if (!path) return false; await this.skins.add(path, slim); return true }
    async dress(run) {
        const account = await this.ready()
        if (account.offline) throw new LauncherError('OFFLINE')
        const now = await run(account.token)
        if (now.skin !== account.skin) { await this.keep({ ...this.account, skin: now.skin }, this.account.refresh); this.tell() }
        return now
    }

    /* ---- modpacks ---- */
    findPacks(words, from) { return this.packs.find({ words, from }) }
    /* A pack that lies on this computer, for example from the owner of a server */
    async bringPack() { this.free(); const path = await this.host.pickFile('pack'); return path ? this.addPack(null, path) : false }
    addPack(project, own) {
        return this.work('pack', null, async ({ signal, step }) => {
            let made = null
            try {
                const id = await this.packs.add(project, { root: this.folder, signal, step, own, make: async wish => { made = (await this.instances.create(wish)).id; return { id: made, folder: this.instances.folder(made) } } })
                await this.store({ ...this.settings, current: id })
                return { id }
            } catch (error) {
                // Half a pack is of no use. The folder was made a moment ago and holds nothing of the player
                if (made) { await rm(this.instances.folder(made), { recursive: true, force: true }); await this.instances.read() }
                throw error
            }
        })
    }

    /* ---- the Crash Doctor ---- */
    async doctor(id) {
        const one = this.instances.get(id), game = this.instances.game(id), folder = this.instances.folder(id)
        const text = await gather({ game, log: this.instances.log(id), played: one.played })
        const mods = one.loader ? await this.mods.list(folder) : []
        const times = await Promise.all(mods.filter(x => x.on).map(async x => [x, (await stat(join(game, 'mods', x.file)).catch(() => null))?.birthtimeMs ?? 0]))
        return { read: text.length > 0, found: text ? examine(text, { memory: one.memory ?? this.settings.memory, mods, newestMod: one.crashed ? times.sort((a, b) => b[1] - a[1])[0]?.[0] ?? null : null }) : [] }
    }
}

/* What the screens may do with the servers on this computer */
const HOST = ['state', 'kinds', 'versions', 'offer', 'portFree', 'pick', 'saves', 'create', 'start', 'stop', 'kill', 'restart', 'command', 'console', 'agree', 'players', 'player', 'whitelist', 'settings', 'change', 'pickJava', 'reinstall', 'remove', 'twin', 'measure', 'graph', 'speed',
    'backups', 'backup', 'restore', 'dropBackup', 'worlds', 'world', 'bringWorld', 'handWorld', 'addons', 'findAddons', 'addAddon', 'addAddons', 'places', 'addonNews', 'rule', 'bringAddon', 'turnAddon', 'removeAddon', 'files', 'file', 'writeFile', 'dropFile', 'needs', 'join', 'share']
/* What the screens may call, and nothing else */
export const CALLS = {
    // What somebody does with a server is noted in its activity
    ...Object.fromEntries(HOST.map(name => [`host:${name}`, async (x, ...rest) => { const out = await x.hosting[name](...rest); x.kit.done(name, rest, out); return out }])),
    ...Object.fromEntries(KIT.map(name => [`kit:${name}`, async (x, ...rest) => { const out = await x.kit[name](...rest); x.kit.done(name, rest, out); return out }])),
    ...Object.fromEntries(Object.entries(FAR).map(([name, run]) => [`far:${name}`, run])), modNews: (x, id) => x.modNews(id),
    'host:folder': (x, id, backups) => x.host.show(backups ? inside(x.hosting.folder(id), 'backups') : x.hosting.root(id)), openEula: x => x.host.browse('https://aka.ms/MinecraftEULA'),
    bringMod: (x, id) => x.bringMod(id), bringPack: x => x.bringPack(), addMods: (x, id, projects) => x.addMods(id, projects), plans: x => x.news.plans(),
    worldsOf: (x, id) => x.worldsOf(id), backupWorld: (x, id, token) => x.backupWorld(id, token), bringWorld: (x, id, file) => x.bringWorld(id, file),
    skins: x => x.skins.list(), addSkin: (x, slim) => x.addSkin(slim), changeSkin: (x, id, slim) => x.skins.change(id, slim), removeSkin: (x, id) => x.skins.remove(id), skinWorn: x => x.dress(t => x.skins.worn(t)), wearSkin: (x, id) => x.dress(t => x.skins.wear(t, id)), usualSkin: x => x.dress(t => x.skins.usual(t)), wearCape: (x, id) => x.dress(t => x.skins.cape(t, id)),
    state: x => x.state(), settings: (x, patch) => x.set(patch ?? {}), pickJava: x => x.pickJava(), pickFolder: x => x.pickFolder(),
    signIn: (x, way) => x.signIn(way), cancelSignIn: x => x.cancelSignIn(), openCodePage: x => x.openCodePage(), signOut: x => x.signOut(), look: x => x.look(),
    versions: x => x.list(), fabric: (x, id) => x.fabric(id), create: (x, wish) => x.create(wish), change: (x, id, patch) => x.change(id, patch), remove: (x, id) => x.remove(id),
    openFolder: (x, id) => x.openFolder(id), openLog: (x, id) => x.openLog(id), openLicences: x => x.host.licences(), windowColours: (x, look) => x.host.colours(look),
    play: (x, id, address, token) => x.play(id, address, token), stop: (x, id) => x.stop(id), repair: (x, id) => x.repair(id), cancel: x => x.cancel(),
    mods: (x, id) => x.listMods(id), findMods: (x, id, words, from) => x.findMods(id, words, from), addMod: (x, id, project) => x.addMod(id, project), switchMod: (x, id, file, on) => x.turnMod(id, file, on), removeMod: (x, id, file) => x.removeMod(id, file),
    findPacks: (x, words, from) => x.findPacks(words, from), addPack: (x, project) => x.addPack(project), doctor: (x, id) => x.doctor(id),
    servers: x => x.servers.list(), addServer: (x, one) => x.servers.add(one ?? {}), removeServer: (x, id) => x.servers.remove(id), ping: (x, address) => ping(address),
    panelWays: x => x.panel.ways(), panelConnect: (x, id) => x.panelConnect(id), cancelGoogle: x => x.cancelGoogle(), panelAccount: x => x.panel.account(),
    panelServers: x => x.panel.list(), panelLoad: (x, id) => x.panel.load(id), panelPower: (x, id, signal) => x.panel.power(id, signal),
    news: x => x.news.get(), copy: (x, text) => { x.host.copy(String(text ?? '').slice(0, 5e5)); return true },
    sitePlace: (x, name, at) => x.host.sites().place(name, at), siteGo: (x, name, way) => x.host.sites().go(name, way), siteAct: (x, name, what) => x.host.sites().act(name, what), siteForget: x => x.host.sites().forget(),
}
