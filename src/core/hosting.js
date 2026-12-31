/* Servers on this computer: made, started, watched, stopped, saved. Every one has a folder of its own with server.json for the
   launcher, server/ for the server itself and backups/. What it says is true: a server counts as running only after it has
   answered a ping, and every number is measured. */
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { copyFile, mkdir, readFile, readdir, rename, rm, stat } from 'node:fs/promises'
import { createServer } from 'node:net'
import { cpus, freemem, networkInterfaces, totalmem } from 'node:os'
import { basename, delimiter, dirname, join } from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import { parseMsptTable } from '../addons/lag/measure.js'
import { LauncherError, cancelled, known, plain } from './errors.js'
import { free, inside, load, save } from './files.js'
import { download } from './download.js'
import { jvmOf, memoryOf, text, versionName } from './instances.js'
import { Meter } from './meter.js'
import { Mods, read as readMod } from './mods.js'
import { pause } from './net.js'
import { pack, sizeOf, walk } from './pack.js'
import * as properties from './properties.js'
import { ping } from './servers.js'
import { KINDS, Software, kindOf } from './software.js'
import { Hangar, Spigot } from './sources.js'
import { compare } from './versions.js'
import * as worlds from './worlds.js'
import { unzip } from './zip.js'

const ID = /^[a-z0-9][a-z0-9-]{0,60}$/
const LINES = 2500
const MB = 1048576
export const PORT = 25565
export const PLAYER = /^[.*]?\w{1,16}$/
const portOf = value => { if (!Number.isInteger(value) || value < 1024 || value > 65535) throw new LauncherError('BAD_INPUT', 'port'); return value }
/* Only switches of Java itself. Something like -javaagent would run a program nobody asked for */
export { jvmOf }
const whole = (value, from, to) => { const n = Number(value); if (!Number.isInteger(n) || n < from || n > to) throw new LauncherError('BAD_INPUT', `a number from ${from} to ${to}`); return n }
const line = (value, most) => String(value ?? '').replace(/[\p{Cc}]/gu, ' ').slice(0, most)

/* server.properties: what the screens may set, and what each may be */
const yes = value => String(!!value), one = (...list) => value => { if (!list.includes(value)) throw new LauncherError('BAD_INPUT', String(value).slice(0, 60)); return value }, count = (from, to) => value => String(whole(value, from, to))
export const RULES = {
    motd: value => String(value ?? '').replace(/\r/g, '').split('\n').slice(0, 2).join('\n').slice(0, 200), 'max-players': count(1, 1000), gamemode: one('survival', 'creative', 'adventure', 'spectator'), difficulty: one('peaceful', 'easy', 'normal', 'hard'), hardcore: yes, pvp: yes,
    'level-seed': value => line(value, 100), 'level-type': one('minecraft:normal', 'minecraft:flat', 'minecraft:large_biomes', 'minecraft:amplified'), 'generate-structures': yes, 'allow-nether': yes, 'enable-command-block': yes, 'spawn-protection': count(0, 1000),
    'view-distance': count(3, 32), 'simulation-distance': count(3, 32), 'white-list': yes, 'enforce-whitelist': yes, 'force-gamemode': yes, 'allow-flight': yes, 'player-idle-timeout': count(0, 10000), 'spawn-monsters': yes,
}
const cleaned = wish => Object.fromEntries(Object.entries(wish ?? {}).filter(([key]) => Object.hasOwn(RULES, key)).map(([key, value]) => [key, RULES[key](value)]))
/* Some settings became game rules in 1.21.9, and all rules got new names in 1.21.11 */
const NAMES = { keepInventory: ['keepInventory', 'keepInventory', 'keep_inventory'], pvp: [null, 'pvp', 'pvp'], 'enable-command-block': [null, 'commandBlocksEnabled', 'command_blocks_work'], 'allow-nether': [null, 'allowEnteringNetherUsingPortals', 'allow_entering_nether_using_portals'], 'spawn-monsters': [null, 'spawnMonsters', 'spawn_monsters'] }
export const ruleName = (key, version) => NAMES[key]?.[compare(version, '1.21.11') >= 0 ? 2 : compare(version, '1.21.9') >= 0 ? 1 : 0] ?? null

const TASKS = ['backup', 'restart', 'command']
const tasksOf = list => (Array.isArray(list) ? list : []).slice(0, 20).map(x => {
    const every = x.every ? whole(x.every, 1, 168) : null, at = every ? null : /^([01]\d|2[0-3]):[0-5]\d$/.test(x.at ?? '') ? x.at : null
    if ((!every && !at) || !TASKS.includes(x.what)) throw new LauncherError('BAD_INPUT', 'schedule')
    return { id: /^[0-9a-f]{8}$/.test(x.id ?? '') ? x.id : randomBytes(4).toString('hex'), what: x.what, every, at, command: x.what === 'command' ? line(x.command, 300) : null, last: Number(x.last) || null }
})
const startOf = x => x && typeof x === 'object' ? { ...typeof x.jar === 'string' && { jar: x.jar }, ...typeof x.list === 'string' && { list: x.list }, ...typeof x.main === 'string' && { main: x.main, classpath: x.classpath.map(String), jvm: (x.jvm ?? []).map(String) } } : null
const clean = (id, x) => ({
    id, name: text(x.name), about: line(x.about, 300), kind: kindOf(x.kind), version: versionName(x.version), build: line(x.build, 60), start: startOf(x.start), ready: !!x.ready, memory: memoryOf(x.memory), port: portOf(x.port), jvm: jvmOf(x.jvm), java: x.java ? String(x.java) : null,
    restart: !!x.restart, auto: !!x.auto, star: !!x.star, keep: x.keep ? whole(x.keep, 1, 50) : 5, tasks: tasksOf(x.tasks), rules: x.rules && typeof x.rules === 'object' ? x.rules : null, instance: x.instance ? String(x.instance) : null, created: Number(x.created) || Date.now(), played: Number(x.played) || null, crashed: !!x.crashed,
})

/* ---- what the server writes ---- */
const COLOURS = /\u001b\[[\d;?]*[A-Za-z]|§[0-9a-fk-orx]/giu
/* [12:34:56 INFO]: text   [12:34:56] [Server thread/INFO] [minecraft/Main]: text */
const HEAD = /^\[[^\]]*\d\d:\d\d:\d\d[^\]]*\](?: \[[^\]]*\])*:? ?/
export const read = raw => {
    const all = raw.replace(COLOURS, '').replace(/[\p{Cc}]/gu, x => x === '\t' ? '    ' : '').slice(0, 2000), head = HEAD.exec(all)?.[0] ?? ''
    const level = /\b(FATAL|ERROR|SEVERE)\b/.test(head) ? 'bad' : /\bWARN(ING)?\b/.test(head) ? 'warn' : head ? 'info' : /^(\s+at |Caused by:|[\w.$]+(Exception|Error)\b)/.test(all) ? 'bad' : 'info'
    return { text: all, level, body: all.slice(head.length) }
}
/* Known reasons for a server that does not come up, in words that help */
const REASONS = [
    [/FAILED TO BIND TO PORT|Address already in use/i, 'Another program uses its port. Give it another one in its settings.'],
    [/agree to the EULA/i, 'The Minecraft EULA is not accepted yet.'],
    [/OutOfMemoryError|could not reserve enough space|insufficient memory/i, 'It ran out of memory. Close other programs, or change its memory in the settings.'],
    [/UnsupportedClassVersionError|requires running the server with Java|Unsupported Java detected/i, 'It runs with the wrong Java. Go back to the automatic Java in its settings.'],
    [/session\.lock|already locked|DirectoryLock/i, 'Another program has its world open. Close the other server or the game that uses it.'],
    [/Incompatible mods found|Some of your mods are incompatible|Missing or unsupported mandatory dependencies/i, 'Its mods do not fit together, or one is missing. The console names them.'],
    [/world was (saved|created) (in|with) a (newer|later) version|Server attempted to load chunk saved with newer version/i, 'Its world comes from a newer version of Minecraft. Use that version for the server.'],
]

const FLAGS = ['-XX:+UseG1GC', '-XX:+ParallelRefProcEnabled', '-XX:MaxGCPauseMillis=200', '-XX:+DisableExplicitGC']
const UTF8 = ['-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-Dstderr.encoding=UTF-8', '-Dstdin.encoding=UTF-8', '-Dsun.stdout.encoding=UTF-8', '-Dsun.stderr.encoding=UTF-8', '-Dterminal.jline=false', '-Dterminal.ansi=false']
export const argumentsOf = ({ start, memory, jvm, kind }) => {
    const own = jvm.some(x => /^-XX:\+Use\w+GC$/.test(x)) ? [] : FLAGS, head = [`-Xms${Math.min(memory, 1024)}M`, `-Xmx${memory}M`, ...own, ...UTF8, ...jvm], quiet = KINDS[kind].proxy ? [] : ['nogui']
    return start.list ? [...head, `@${start.list}`, ...quiet] : start.main ? [...head, ...start.jvm, '-cp', start.classpath.join(delimiter), start.main, ...quiet] : [...head, '-jar', start.jar, ...quiet]
}

/* What a backup leaves out, because the launcher can download it again or nobody needs it */
const AGAIN = way => /^(libraries|versions|cache|logs|crash-reports|\.fabric|\.quilt|\.mixin\.out|bundler)(\/|$)/.test(way) || /^(server|installer)\.jar$/.test(way) || /^[^/]*\.log$/.test(way) || /(^|\/)session\.lock$/.test(way)
const BACKUP = /^\d{4}-\d\d-\d\d \d\d-\d\d-\d\d (manual|auto|before)\.zip$/
const NOTE = 'radhey-server.json', LIST = 'radhey-mods.json'
const stamp = (d = new Date()) => `${d.getFullYear()}-${[d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-')} ${[d.getHours(), d.getMinutes(), d.getSeconds()].map(x => String(x).padStart(2, '0')).join('-')}`
const TEXTS = /\.(txt|ya?ml|json5?|properties|toml|conf|cfg|ini|log|md|mcmeta|csv|sk|lang|list|xml)$/i

const open = port => new Promise(yes => { const door = createServer(); door.once('error', () => yes(false)); door.listen({ port, host: '0.0.0.0', exclusive: true }, () => door.close(() => yes(true))) })
export const lan = (cards = networkInterfaces()) => Object.entries(cards).flatMap(([name, list]) => (list ?? []).filter(x => x.family === 'IPv4' && !x.internal && !x.address.startsWith('169.254.')).map(x => ({ address: x.address, virtual: /vethernet|virtualbox|vmware|hyper-v|wsl|docker|loopback|tailscale|zerotier/i.test(name) }))).sort((a, b) => a.virtual - b.virtual)[0]?.address ?? null
/* How much memory is sensible: Windows keeps some, and so does the game when it runs on the same computer */
export const advice = ({ total, game = 2048 }) => {
    const step = n => Math.floor(n / 512) * 512, most = Math.max(1024, step(total - Math.max(2048, total / 5))), good = Math.max(1024, Math.min(4096, step(most - game)))
    return { total, most, good }
}

export class Hosting extends EventEmitter {
    /* `x` is the launcher: folder, versions, java, instances, packs, jobs and the host */
    constructor(x) { super(); this.x = x; this.all = new Map(); this.live = new Map(); this.picks = new Map(); this.sizes = new Map(); this.meter = new Meter(); this.wait = 90000; this.late = 40 }
    get home() { return join(this.x.folder, 'servers') }
    /* Megabytes nobody uses right now */
    room() { return Math.floor(freemem() / MB) }
    async read() {
        this.software = new Software(this.x.versions, this.x.addresses.software)
        this.all.clear(); this.sizes.clear()
        for (const id of (await readdir(this.home).catch(() => [])).filter(x => ID.test(x))) {
            const found = await load(inside(this.home, id, 'server.json')).catch(() => null)
            try { if (found) this.all.set(id, clean(id, found)) } catch { /* not one of ours */ }
        }
        this.tell()
    }
    get(id) { const found = this.all.get(id); if (!found) throw new LauncherError('BAD_INPUT', 'server'); return found }
    folder(id) { this.get(id); return inside(this.home, id) }
    root(id) { return inside(this.folder(id), 'server') }
    async keep(next) { const { id, ...rest } = next; this.all.set(id, next); await save(inside(this.home, id, 'server.json'), rest); this.tell(); return next }
    calm(id) { this.get(id); if (this.live.has(id)) throw new LauncherError('HOST_ON'); if (this.x.job?.shown.server === id && this.x.job.shown.kind !== 'join') throw new LauncherError('BUSY') }

    /* ---- what the screens see ---- */
    stateOf(x) { return this.live.get(x.id)?.state ?? (this.x.job?.shown.server === x.id && this.x.job.shown.kind === 'host' ? 'installing' : !x.ready ? 'broken' : x.crashed ? 'crashed' : 'offline') }
    list() {
        return [...this.all.values()].sort((a, b) => b.star - a.star || (b.played ?? b.created) - (a.played ?? a.created)).map(x => {
            const live = this.live.get(x.id), { start, rules, java, ...rest } = x
            return { ...rest, ownJava: !!java, software: KINDS[x.kind].name, addons: KINDS[x.kind].addons, proxy: !!KINDS[x.kind].proxy, state: this.stateOf(x), problem: live?.problem ?? this.troubles?.get(x.id) ?? null, players: live ? [...live.players.keys()] : [], most: live?.most ?? null, up: live?.ready ?? null, cpu: live?.cpu ?? null, used: live?.used ?? null, disk: this.sizes.get(x.id) ?? null }
        })
    }
    state() { return { servers: this.list(), lan: lan(), advice: advice({ total: Math.floor(totalmem() / MB) }), free: this.room(), cores: cpus().length } }
    tell() { if (this.telling) return; this.telling = setTimeout(() => { this.telling = null; this.emit('host', this.state()) }, this.late); this.telling.unref?.() }
    kinds() { return Object.entries(KINDS).map(([id, x]) => ({ id, name: x.name, text: x.text, addons: x.addons, proxy: !!x.proxy, join: x.join ?? null })) }
    async measure(id) { this.sizes.set(id, await sizeOf(this.root(id))); this.tell(); return this.sizes.get(id) }

    /* ---- things the player chose in a window of the system. The screens get a word for them, never a way they could change ---- */
    remember(path, more) { const token = randomBytes(8).toString('hex'); this.picks.set(token, path); return { token, name: basename(path), ...more } }
    chosen(token) { const path = this.picks.get(token); if (!path) throw new LauncherError('BAD_INPUT', 'choice'); return path }
    async pick(what) {
        const path = await this.x.host.pickFile(what)
        if (!path) return null
        return this.remember(path, what === 'server' ? { found: await this.look(path) } : what === 'backup' ? { found: await this.peek(path) } : what === 'world' || what === 'world-zip' ? { found: await worlds.about(path) } : {})
    }
    async saves() {
        const { x } = this, own = x.instances.list().map(i => ({ from: i.name, folder: join(x.instances.game(i.id), 'saves') }))
        const official = x.official ? [{ from: 'Minecraft Launcher', folder: join(x.official, 'saves') }] : []
        return (await worlds.saves([...own, ...official])).slice(0, 200).map(({ path, ...rest }) => ({ ...rest, token: this.remember(path).token }))
    }
    /* What kind of server lies in a folder? A guess the player can change */
    async look(path) {
        const names = await readdir(path).catch(() => []), has = name => names.includes(name), there = way => stat(join(path, way)).then(() => true, () => false)
        const now = await properties.read(path).catch(() => ({})), history = await load(join(path, 'version_history.json')).catch(() => null)
        const kind = has('velocity.toml') ? 'velocity' : await there('libraries/net/neoforged/neoforge') ? 'neoforge' : await there('libraries/net/minecraftforge/forge') ? 'forge' : has('purpur.yml') ? 'purpur' : has('.quilt') || names.some(x => /^quilt-server/.test(x)) ? 'quilt' : has('.fabric') || names.some(x => /^fabric-server/.test(x)) ? 'fabric' : has('bukkit.yml') || has('paper.yml') ? 'paper' : 'vanilla'
        const version = /\(MC: ([\d.]+)\)/.exec(history?.currentVersion ?? '')?.[1] ?? (await worlds.about(join(path, now['level-name'] || 'world')))?.version ?? null
        if (!Object.keys(now).length && kind === 'vanilla' && !has('eula.txt')) throw new LauncherError('BAD_INPUT', 'This folder holds no server')
        return { kind, version: version && /^[\d.]+$/.test(version) ? version : null, motd: now.motd ?? null, world: now['level-name'] ?? null }
    }

    /* ---- making one ---- */
    async port(wish = PORT, but) { const taken = new Set([...this.all.values()].filter(x => x.id !== but).map(x => x.port)); for (let port = wish; port < 65536; port++) if (!taken.has(port) && await open(port)) return port; throw new LauncherError('HOST_PORT', { port: wish }) }
    portFree(port, but) { portOf(port); return [...this.all.values()].some(x => x.id !== but && x.port === port) ? false : open(port) }
    versions(kind) { return this.software.list(kind) }
    async offer() { return { ...advice({ total: Math.floor(totalmem() / MB), game: this.x.settings.memory }), free: this.room(), cores: cpus().length, port: await this.port(), disk: await free(this.x.folder) } }

    /* The program of a server with everything it needs, into its folder. Worlds and settings are not touched */
    async fetch(x, kind, version, { signal, step }, jar) {
        const root = this.root(x.id), plan = await this.software.plan(kind, version, signal)
        const program = await this.program({ ...x, kind, version }, plan.game, { signal, progress: step('java') })
        if (jar) await copyFile(jar, join(root, 'server.jar'))
        await download(plan.files.map(({ way, ...file }) => ({ ...file, path: inside(root, way) })), { root, signal, progress: step('server') })
        if (plan.installer) {
            step('install')
            const log = await this.tool(program, ['-jar', plan.installer, '--installServer'], root, signal)
            await rm(join(root, plan.installer), { force: true })
            if (!await stat(inside(root, plan.start.list)).then(() => true, () => false)) throw new LauncherError('HOST_INSTALL', log.slice(-300))
        }
        return { kind, version, build: plan.build, start: plan.start, early: plan.early }
    }
    /* A program that does one thing and ends */
    tool(program, args, cwd, signal) {
        return new Promise((yes, no) => {
            const child = spawn(program, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }), stop = () => child.kill()
            let out = ''
            for (const x of [child.stdout, child.stderr]) x.on('data', data => { out = (out + data).slice(-20000) })
            signal?.addEventListener('abort', stop, { once: true })
            child.once('error', no)
            child.once('close', code => { signal?.removeEventListener('abort', stop); signal?.aborted ? no(cancelled()) : code === 0 ? yes(out) : no(new LauncherError('HOST_INSTALL', out.trim().slice(-300))) })
        })
    }
    async program(x, game, more = {}) {
        const { java, versions } = this.x
        const about = game ?? await versions.version(KINDS[x.kind].proxy ? (await versions.list(more.signal)).latest.release : x.version, more.signal)
        const path = await java.ready(about, { ...more, own: x.java })
        // The one without a window prints nothing, and here every line counts
        return /^javaw\.exe$/i.test(basename(path)) ? join(dirname(path), 'java.exe') : path
    }

    create(wish = {}) {
        const from = { kind: 'new', ...wish.from }
        if (!['new', 'save', 'world-zip', 'instance', 'server', 'pack', 'backup'].includes(from.kind)) throw new LauncherError('BAD_INPUT', 'way')
        const { x } = this, id = this.idFor(text(wish.name))
        const made = { id, name: text(wish.name), about: line(wish.about, 300), kind: from.kind === 'pack' ? 'fabric' : kindOf(wish.kind), version: from.kind === 'pack' ? '0' : versionName(wish.version), memory: memoryOf(wish.memory), port: portOf(wish.port), jvm: jvmOf(wish.jvm), restart: wish.restart !== false, auto: false, created: Date.now() }
        // Agreed by the player himself, with the box next to the link. Nothing here ever does that for him
        if (!KINDS[made.kind].proxy && wish.eula !== true) throw new LauncherError('HOST_EULA')
        const settings = cleaned(wish.settings), path = from.token ? this.chosen(from.token) : null
        if (from.kind !== 'new' && from.kind !== 'instance' && from.kind !== 'pack' && !path) throw new LauncherError('BAD_INPUT', 'choice')
        const source = from.kind === 'instance' ? x.instances.get(from.id) : null
        if (made.kind === 'custom' && !wish.jar) throw new LauncherError('BAD_INPUT', 'server file')
        return x.work('host', null, async job => {
            const { signal, step } = job
            step('check')
            if (!await this.portFree(made.port)) throw new LauncherError('HOST_PORT', { port: made.port })
            const root = join(this.home, id, 'server')
            await mkdir(root, { recursive: true })
            try {
                let next = await this.keep(clean(id, made))
                if (from.kind === 'pack') {
                    // Which version it is stands in the pack
                    const { version } = await x.packs.serve(from.project, { root: x.folder, folder: this.folder(id), game: root, signal, step })
                    next = await this.keep({ ...next, version })
                }
                const { early, ...program } = await this.fetch(next, next.kind, next.version, job, wish.jar ? this.chosen(wish.jar) : null)
                next = { ...next, ...program }
                const progress = step('world')
                let level = 'world'
                if (from.kind === 'server') { await worlds.copy(path, root, { signal, progress, skip: AGAIN }); level = null }
                else if (from.kind === 'backup') { await this.unfold(path, this.folder(id), root, signal); level = null }
                else if (from.kind === 'save') { if ([...x.games.keys()].some(g => path.startsWith(x.instances.game(g)))) throw new LauncherError('RUNNING'); level = await worlds.bring(path, root, 'world', { signal, progress }) }
                else if (from.kind === 'world-zip') level = await worlds.unpack(path, root, 'world', { signal })
                if (source?.loader && KINDS[next.kind].join === 'fabric') { step('mods'); await this.modsFrom(source.id, id) }
                if (!KINDS[next.kind].proxy) {
                    await save(join(root, 'eula.txt'), `# Agreed in Radhey Launcher (https://aka.ms/MinecraftEULA)\n# ${new Date().toISOString()}\neula=true\n`)
                    await properties.change(root, { ...settings, 'server-port': next.port, ...level && { 'level-name': level, 'online-mode': 'true' } })
                    const rules = { keepInventory: wish.keepInventory ? 'true' : undefined, ...Object.fromEntries(['pvp', 'enable-command-block', 'allow-nether'].filter(k => k in settings).map(k => [k, settings[k]])) }
                    next.rules = Object.fromEntries(Object.entries(rules).filter(([k, v]) => v !== undefined && ruleName(k, next.version)).map(([k, v]) => [ruleName(k, next.version), v]))
                } else await this.bind(root, next.port)
                await this.keep({ ...next, ready: true })
                if (path) await this.x.importer?.used(path)
                this.emit('note', { id, what: 'start', text: 'The server was made' })
            } catch (error) {
                // Made a moment ago, and nothing of the player is only in here
                this.all.delete(id); this.tell()
                await rm(join(this.home, id), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {})
                throw error
            }
            this.measure(id).catch(() => {})
            return { id }
        }, { server: id, name: made.name })
    }
    idFor(name) { const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); return `${base || 'server'}-${randomBytes(3).toString('hex')}` }
    /* Velocity has its port in a file of its own */
    async bind(root, port) {
        const at = join(root, 'velocity.toml'), old = await readFile(at, 'utf8').catch(() => null)
        // Without the file it makes one with its usual port, so a start is needed first; the port goes along on the command line
        if (old) await save(at, old.replace(/^(\s*bind\s*=\s*)"[^"]*"/m, `$1"0.0.0.0:${port}"`))
    }
    /* Mods of an instance that do something on a server too */
    async modsFrom(instance, id) {
        const { x } = this, from = x.instances.folder(instance), to = this.folder(id), known = await load(join(from, 'mods.json'), {}), kept = {}
        const files = (await readdir(join(from, 'minecraft', 'mods')).catch(() => [])).filter(y => y.endsWith('.jar'))
        const sides = await x.packs.sides(files.map(y => join(from, 'minecraft', 'mods', y))).catch(() => new Map())
        await mkdir(join(to, 'server', 'mods'), { recursive: true })
        for (const file of files) {
            const path = join(from, 'minecraft', 'mods', file), side = sides.get(path)?.server ?? ((await readMod(path).catch(() => ({}))).side === 'client' ? 'unsupported' : 'optional')
            if (side === 'unsupported') continue
            await copyFile(path, join(to, 'server', 'mods', file)); if (known[file]) kept[file] = { ...known[file], ...sides.get(path) }
        }
        await save(join(to, 'mods.json'), kept)
    }

    /* ---- running it ---- */
    async agreed(id) { return /^\s*eula\s*=\s*true\s*$/mi.test(await readFile(join(this.root(id), 'eula.txt'), 'utf8').catch(() => '')) }
    async agree(id, yes) { if (yes !== true) throw new LauncherError('HOST_EULA'); this.calm(id); await save(join(this.root(id), 'eula.txt'), `# Agreed in Radhey Launcher (https://aka.ms/MinecraftEULA)\n# ${new Date().toISOString()}\neula=true\n`); return true }

    async start(id, { force = false } = {}) {
        this.calm(id)
        const x = this.get(id)
        if (!x.ready || !x.start) throw new LauncherError('HOST_BROKEN')
        // Taken at once: two quick clicks must not become two servers on one world
        const live = { state: 'starting', lines: [], n: 0, players: new Map(), waits: [], hides: [], began: Date.now(), ready: null, most: null, crashes: this.live.get(id)?.crashes }
        live.running = new Promise((yes, no) => { live.up = yes; live.down = no }); live.running.catch(() => {})
        live.over = new Promise(yes => { live.end = yes })
        this.live.set(id, live); this.troubles?.delete(id); this.tell()
        try {
            if (!KINDS[x.kind].proxy && !await this.agreed(id)) throw new LauncherError('HOST_EULA')
            if (!await open(x.port)) throw new LauncherError('HOST_PORT', { port: x.port })
            const room = this.room()
            if (!force && room < x.memory / 2) throw new LauncherError('HOST_MEMORY', { need: x.memory, free: room })
            const program = await this.program(x), root = this.root(id)
            if (live.stopping) throw cancelled()
            const env = { ...process.env }
            for (const key of ['ELECTRON_RUN_AS_NODE', '_JAVA_OPTIONS', 'JAVA_TOOL_OPTIONS', 'JDK_JAVA_OPTIONS']) delete env[key]
            const child = spawn(program, [...argumentsOf(x), ...KINDS[x.kind].proxy ? ['--port', String(x.port)] : []], { cwd: root, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
            live.child = child
            child.stdin.on('error', () => {})
            for (const stream of [child.stdout, child.stderr]) {
                const words = new StringDecoder('utf8'); let rest = ''
                stream.on('data', data => { const all = (rest + words.write(data)).split(/\r?\n/); rest = all.pop().slice(-4000); for (const one of all) this.heard(id, live, one) })
                stream.once('end', () => { if (rest) this.heard(id, live, rest) })
            }
            const gone = new Promise(yes => child.once('close', (code, signal) => yes({ code, signal })))
            await new Promise((yes, no) => { child.once('spawn', yes); child.once('error', no) })
            gone.then(how => this.ended(id, live, how))
        } catch (error) {
            this.live.delete(id); live.down(error); live.end(); this.tell()
            throw error
        }
        await this.keep({ ...x, played: Date.now(), crashed: false })
        this.emit('note', { id, what: 'start', text: 'The server was started' })
        this.beat()
        return true
    }
    write(id, live, text, level) { const one = { n: ++live.n, text, level }; live.lines.push(one); if (live.lines.length > LINES) live.lines.splice(0, 200); (live.fresh ??= []).push(one); live.speaking ??= setTimeout(() => { live.speaking = null; const lines = live.fresh; live.fresh = null; this.emit('console', { id, lines }) }, 100) }
    heard(id, live, raw) {
        const { text: all, level, body } = read(raw)
        if (!all.trim()) return
        const now = Date.now()
        live.waits = live.waits.filter(w => { const found = w.test.exec(body); if (found) { clearTimeout(w.timer); w.yes(found) } return !found })
        live.hides = live.hides.filter(x => x.until > now)
        if (!live.hides.some(x => x.test.test(body))) this.write(id, live, all, level)
        live.why ??= REASONS.find(([test]) => test.test(all))?.[1]
        if (live.state === 'starting' && !live.done && (/^Done \([\d.,]+ ?m?s\)!/.test(body) || /^Listening on \//.test(body))) { live.done = true; this.answers(id, live) }
        // A chat message has its <Name> in front, so nobody can write one of these lines by himself
        const named = /^UUID of player ([.*]?\w{1,16}) is ([0-9a-f-]{36})$/.exec(body)
        if (named) live.uuids = new Map([...live.uuids ?? [], [named[1], named[2]]].slice(-50))
        const came = /^([.*]?\w{1,16})(?: \(formerly known as [^)]*\))? joined the game$/.exec(body)?.[1], went = /^([.*]?\w{1,16}) left the game$/.exec(body)?.[1]
        if (came) { live.players.set(came, now); this.emit('note', { id, what: 'join', text: `${came} joined` }); this.seen(id, came, { uuid: live.uuids?.get(came) }).catch(() => {}); this.tell() }
        if (went) { const since = live.players.get(went); live.players.delete(went); this.emit('note', { id, what: 'leave', text: `${went} left` }); this.seen(id, went, { time: since ? now - since : 0 }).catch(() => {}); this.tell() }
    }
    /* The server says it is done. It counts only when it also answers like the game would ask it */
    async answers(id, live) {
        const { port } = this.get(id)
        for (let i = 0; i < 40 && this.live.get(id) === live; i++) {
            const now = await ping(`127.0.0.1:${port}`, { wait: 3000 }).catch(() => null)
            // Some owners switch the answer to a ping off; then an open door has to do
            if (now || (i > 5 && !await open(port))) {
                if (this.live.get(id) !== live || live.state !== 'starting') return
                live.state = 'running'; live.ready = Date.now(); live.most = now?.most ?? null; live.up()
                this.tell(); this.emit('up', { id })
                return this.first(id, live)
            }
            await pause(500)
        }
    }
    /* What can only be set in a running world, once */
    async first(id) { const x = this.get(id); if (!x.rules) return; for (const [name, value] of Object.entries(x.rules)) if (/^\w+$/.test(name) && /^\w+$/.test(value)) this.send(id, `gamerule ${name} ${value}`); await this.keep({ ...x, rules: null }) }
    async ended(id, live, { code }) {
        for (const w of live.waits) { clearTimeout(w.timer); w.no(new LauncherError('HOST_OFF')) }
        for (const [name, since] of live.players) await this.seen(id, name, { time: Date.now() - since }).catch(() => {})
        clearTimeout(live.killer); this.meter.forget(live.child.pid)
        this.live.delete(id)
        const x = this.all.get(id), crashed = !live.stopping && (code !== 0 || (!live.ready && !live.done))
        const problem = crashed ? plain(new LauncherError('HOST_CRASHED', live.why ? { why: live.why } : undefined)) : null
        this.old ??= new Map(); this.old.set(id, live.lines)
        this.write(id, live, crashed ? `The server ended with an error (${code ?? 'killed'}).` : 'The server has stopped.', crashed ? 'bad' : 'note')
        this.troubles ??= new Map(); if (problem) this.troubles.set(id, problem); else this.troubles.delete(id)
        live.down(new LauncherError('HOST_CRASHED', live.why ? { why: live.why } : undefined))
        if (x) await this.keep({ ...x, crashed }).catch(() => {})
        await this.history(id).catch(() => {})
        live.end()
        this.emit('note', { id, what: crashed ? 'crash' : 'stop', text: crashed ? `The server ended with an error${live.why ? `. ${live.why}` : ''}` : 'The server stopped' })
        this.emit('down', { id, crashed })
        if (!this.live.size) this.rest()
        if (!crashed || !x?.restart || !live.ready || this.leaving) return
        // Up again by itself, but not for ever
        const crashes = [...live.crashes ?? [], Date.now()].filter(t => Date.now() - t < 6e5)
        if (crashes.length >= 3) { this.troubles.set(id, plain(new LauncherError('HOST_LOOP'))); this.tell(); return this.emit('problem', plain(new LauncherError('HOST_LOOP', x.name))) }
        await pause(this.again ?? 5000)
        if (this.live.has(id) || !this.all.has(id) || this.leaving) return
        await this.start(id, { force: true }).then(() => { const now = this.live.get(id); if (now) now.crashes = crashes }).catch(error => { this.troubles.set(id, plain(error)); this.tell() })
    }
    send(id, command) { const live = this.live.get(id); if (!live?.child) throw new LauncherError('HOST_OFF'); live.child.stdin.write(`${command}\n`) }
    command(id, value) {
        const live = this.live.get(id), command = line(value, 1000).trim().replace(/^\//, '')
        if (!live?.child) throw new LauncherError('HOST_OFF')
        if (!command) return false
        this.write(id, live, `> ${command}`, 'own')
        // The same as the button: the launcher has to know that this is no crash
        if (/^(stop|end|shutdown)$/i.test(command)) { this.stop(id); return true }
        this.send(id, command)
        return true
    }
    /* A game rule by the name it has in this version */
    rule(id, key, on) { const name = ruleName(key, this.get(id).version); if (!name) throw new LauncherError('BAD_INPUT', 'rule'); return this.command(id, `gamerule ${name} ${!!on}`) }
    /* Waits for a line of the server */
    expect(id, test, wait = 10000) { const live = this.live.get(id); if (!live) return Promise.reject(new LauncherError('HOST_OFF')); return new Promise((yes, no) => { const one = { test, yes, no }; one.timer = setTimeout(() => { live.waits = live.waits.filter(x => x !== one); no(new LauncherError('HOST_LATE')) }, wait); live.waits.push(one) }) }
    async stop(id) {
        const live = this.live.get(id)
        if (!live) return false
        if (!live.stopping) {
            live.stopping = true; live.state = 'stopping'; this.tell()
            live.child?.stdin.write(KINDS[this.get(id).kind].proxy ? 'shutdown\n' : 'stop\n')
            // It gets time to save. After that it would never stop by itself
            live.killer = setTimeout(() => live.child?.kill(), this.wait)
        }
        await live.over
        return true
    }
    kill(id) { const live = this.live.get(id); if (!live?.child) return false; live.stopping = true; live.state = 'stopping'; live.child.kill(); this.tell(); return true }
    async restart(id) { if (this.live.has(id)) await this.stop(id); return this.start(id, { force: true }) }
    async stopAll() { this.leaving = true; await Promise.all([...this.live.keys()].map(id => this.stop(id))); await Promise.all([...this.all.keys()].map(id => this.history(id).catch(() => {}))); this.rest(); this.meter.close() }
    /* The whole line a server is started with, for whoever wants to see it */
    line(x) { return ['java', ...argumentsOf(x), ...KINDS[x.kind].proxy ? ['--port', String(x.port)] : []].map(y => /\s/.test(y) ? `"${y}"` : y).join(' ') }
    console(id) { this.get(id); return this.live.get(id)?.lines ?? this.old?.get(id) ?? [] }

    /* ---- numbers ---- */
    beat() {
        if (this.beating) return
        this.beating = setInterval(() => { this.sample().catch(() => {}); this.clock().catch(() => {}) }, 3000); this.beating.unref?.()
    }
    rest() { clearInterval(this.beating); this.beating = null; this.meter.close() }
    async sample() {
        const running = [...this.live].filter(([, x]) => x.child?.pid)
        const found = await this.meter.read(running.map(([, x]) => x.child.pid))
        for (const [id, live] of running) {
            const now = found.get(live.child.pid)
            if (!now) continue
            live.cpu = now.cpu; live.used = now.memory
            if (now.cpu !== null) { const all = await this.samples(id); all.fine.push([Date.now(), Math.round(now.cpu * 10) / 10, Math.round(now.memory / MB), live.players.size, live.tps ?? null]); while (all.fine.length > 1300) all.fine.shift(); this.coarse(all) }
        }
        if (found.size) this.tell()
    }
    /* Every 3 seconds for the last hour, one average a minute for the last week. Only what was measured: no server, no points */
    async samples(id) { this.graphs ??= new Map(); if (!this.graphs.has(id)) this.graphs.set(id, { fine: [], slow: (await load(inside(this.home, id, 'history.json'), []).catch(() => [])).filter(x => Array.isArray(x) && x[0] > Date.now() - 6048e5), from: Date.now() }); return this.graphs.get(id) }
    coarse(all) {
        if (Date.now() - all.from < 60000) return
        const some = all.fine.filter(x => x[0] >= all.from), mean = i => { const list = some.map(x => x[i]).filter(x => x !== null); return list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length * 10) / 10 : null }
        all.from = Date.now()
        if (some.length) all.slow.push([some.at(-1)[0], mean(1), mean(2), Math.max(...some.map(x => x[3])), mean(4)])
        while (all.slow.length > 10080) all.slow.shift()
        all.changed = true
    }
    async history(id) { const all = this.graphs?.get(id); if (all?.changed && this.all.has(id)) { all.changed = false; await save(inside(this.home, id, 'history.json'), JSON.stringify(all.slow)) } }
    async graph(id, minutes) { this.get(id); const all = await this.samples(id), from = Date.now() - whole(minutes, 1, 10080) * 60000, list = (minutes <= 60 ? all.fine : all.slow).filter(x => x[0] >= from), every = Math.ceil(list.length / 400); return list.filter((x, i) => i % every === 0 || i === list.length - 1) }
    /* How well it keeps up, asked in its own words. The answers stay out of the console */
    async speed(id) {
        const x = this.get(id), live = this.live.get(id), quiet = test => live.hides.push({ test, until: Date.now() + 4000 })
        if (live?.state !== 'running' || KINDS[x.kind].proxy) return null
        try {
            if (['paper', 'purpur', 'folia'].includes(x.kind)) {
                if (x.kind === 'folia') return null
                quiet(/^TPS from last|^Server tick times|^\W{0,3}[\d.]+\/[\d.]+\/[\d.]+/)
                const tps = this.expect(id, /^TPS from last ([^:]*): (.+)$/, 4000), time = this.expect(id, /^\W{0,3}([\d.]+\/[\d.]+\/[\d.]+.*)$/, 4000).catch(() => null)
                this.send(id, 'tps'); this.send(id, 'mspt')
                const [, names, values] = await tps, numbers = values.match(/\d+(\.\d+)?/g) ?? []
                live.rates = names.split(',').map((x, i) => ({ window: x.trim(), tps: Math.min(20, Number(numbers[i])) })).filter(x => Number.isFinite(x.tps))
                live.table = parseMsptTable([(await time)?.[1] ?? '']); live.whole = !!live.table
                live.tps = live.rates[0]?.tps ?? null; live.mspt = live.table?.[0].avg ?? null
            } else {
                if (compare(x.version, '1.20.3') < 0) return null
                quiet(/^(The game is |Target tick rate|Average time per tick|Percentiles)/)
                const time = this.expect(id, /^Average time per tick: ([\d.]+) ?ms/, 4000)
                this.send(id, 'tick query')
                live.mspt = Number((await time)[1]); live.tps = Math.min(20, Math.round(1000 / Math.max(live.mspt, 0.01) * 10) / 10)
                // This software names one average only, so it stands for every span
                live.rates = null; live.whole = false; live.table = ['5s', '10s', '1m'].map(window => ({ window, avg: live.mspt, min: live.mspt, max: live.mspt }))
            }
            return { tps: live.tps, mspt: live.mspt, rates: live.rates, table: live.table, whole: live.whole }
        } catch { return null }
    }

    /* ---- players ---- */
    /* One after the other: two players in the same moment would write over each other */
    seen(id, name, what) { this.books ??= new Map(); const next = (this.books.get(id) ?? Promise.resolve()).then(() => this.note(id, name, what)); this.books.set(id, next.catch(() => {})); return next }
    async note(id, name, { uuid, time = 0 }) {
        const at = inside(this.home, id, 'players.json'), all = await load(at, {}), old = Object.hasOwn(all, name) ? all[name] : { first: Date.now(), time: 0 }
        all[name] = { ...old, ...uuid && { uuid }, last: Date.now(), time: (old.time ?? 0) + time }
        await save(at, all)
    }
    async players(id) {
        const root = this.root(id), live = this.live.get(id), lists = await Promise.all(['ops', 'whitelist', 'banned-players'].map(x => load(join(root, `${x}.json`), []).then(y => Array.isArray(y) ? y : [], () => [])))
        const [ops, white, banned] = lists.map(list => new Map(list.filter(x => x?.name).map(x => [String(x.name).slice(0, 17), x]))), seen = await load(inside(this.home, id, 'players.json'), {})
        const names = new Set([...live?.players.keys() ?? [], ...Object.keys(seen), ...ops.keys(), ...white.keys(), ...banned.keys()])
        return { whitelist: (await properties.read(root))['white-list'] === 'true', players: [...names].filter(x => PLAYER.test(x)).map(name => { const since = live?.players.get(name) ?? null, old = Object.hasOwn(seen, name) ? seen[name] : {}; return { name, uuid: old.uuid ?? ops.get(name)?.uuid ?? white.get(name)?.uuid ?? null, online: since, last: old.last ?? null, time: (old.time ?? 0) + (since ? Date.now() - since : 0), op: ops.has(name), white: white.has(name), banned: banned.has(name) ? String(banned.get(name).reason ?? 'Banned').slice(0, 200) : null } }).sort((a, b) => !!b.online - !!a.online || (b.last ?? 0) - (a.last ?? 0)) }
    }
    async player(id, name, what, more) {
        if (!PLAYER.test(name ?? '')) throw new LauncherError('BAD_INPUT', 'player')
        const why = line(more, 200).trim(), commands = { op: `op ${name}`, deop: `deop ${name}`, kick: `kick ${name} ${why}`, ban: `ban ${name} ${why}`, unban: `pardon ${name}`, white: `whitelist add ${name}`, unwhite: `whitelist remove ${name}`, tell: why ? `tell ${name} ${why}` : null }
        const command = commands[what] ?? (what === 'gamemode' && ['survival', 'creative', 'adventure', 'spectator'].includes(more) ? `gamemode ${more} ${name}` : what === 'to' && PLAYER.test(more ?? '') ? `tp ${name} ${more}` : null)
        if (!command) throw new LauncherError('BAD_INPUT', 'action')
        this.command(id, command.trim())
        await pause(400)
        return true
    }
    async whitelist(id, on) { const live = this.live.get(id); if (live) { this.command(id, `whitelist ${on ? 'on' : 'off'}`); await pause(400) } else await properties.change(this.root(id), { 'white-list': !!on, 'enforce-whitelist': !!on }); return true }

    /* ---- its settings ---- */
    async settings(id) { const x = this.get(id), all = await properties.read(this.root(id)); return { values: Object.fromEntries(Object.keys(RULES).filter(k => k in all).map(k => [k, all[k]])), jvm: x.jvm.join(' '), java: x.java, eula: KINDS[x.kind].proxy || await this.agreed(id) } }
    async change(id, patch = {}) {
        const x = this.get(id), next = { ...x }
        if ('name' in patch) next.name = text(patch.name)
        if ('about' in patch) next.about = line(patch.about, 300)
        for (const key of ['restart', 'auto', 'star']) if (key in patch) next[key] = !!patch[key]
        if ('keep' in patch) next.keep = whole(patch.keep, 1, 50)
        if ('tasks' in patch) next.tasks = tasksOf(patch.tasks)
        if ('memory' in patch) next.memory = memoryOf(patch.memory)
        if ('jvm' in patch) next.jvm = jvmOf(patch.jvm)
        if (patch.java === null) next.java = null
        const settings = cleaned(patch.settings)
        if ('port' in patch) { next.port = portOf(patch.port); if (next.port !== x.port) { this.calm(id); if (!await this.portFree(next.port, id)) throw new LauncherError('HOST_PORT', { port: next.port }); settings['server-port'] = next.port } }
        if (Object.keys(settings).length) {
            // The server writes this file itself while it runs, and would put the old values back
            this.calm(id)
            if (KINDS[x.kind].proxy) await this.bind(this.root(id), next.port)
            else {
                const old = await properties.read(this.root(id))
                await this.x.kit?.past(id, 'server.properties')
                await properties.change(this.root(id), settings)
                const rules = Object.fromEntries(Object.keys(NAMES).filter(k => k in settings && settings[k] !== old[k] && ruleName(k, x.version)).map(k => [ruleName(k, x.version), settings[k]]))
                if (Object.keys(rules).length) next.rules = { ...next.rules, ...rules }
            }
        }
        await this.keep(next)
        return true
    }
    async pickJava(id) { this.calm(id); const path = await this.x.host.pickJava(); if (!path) return false; await this.x.java.own(path); await this.keep({ ...this.get(id), java: path }); return true }
    /* Another version, or a newer build of the same one. A backup comes first */
    reinstall(id, wish = {}) {
        this.calm(id)
        const x = this.get(id), kind = wish.kind ? kindOf(wish.kind) : x.kind, version = versionName(wish.version ?? x.version), family = ['vanilla', 'paper', 'purpur']
        if (kind !== x.kind && !(family.includes(x.kind) && ['paper', 'purpur'].includes(kind))) throw new LauncherError('BAD_INPUT', 'These two keep their worlds differently')
        if (kind === 'custom') throw new LauncherError('BAD_INPUT', 'Your own file')
        return this.x.work('host', null, async job => {
            if (x.ready) await this.save(id, 'before', job)
            const { early, ...program } = await this.fetch(x, kind, version, job)
            await this.keep({ ...this.get(id), ...program, ready: true, crashed: false })
            return true
        }, { server: id, name: x.name })
    }
    async remove(id) { this.calm(id); await this.x.host.trash(this.folder(id)); for (const list of [this.all, this.sizes, this.graphs, this.old, this.troubles]) list?.delete(id); this.tell(); return true }
    /* The same settings, plugins and software once more, without worlds and players */
    async twin(id) {
        this.calm(id)
        const x = this.get(id), root = this.root(id), names = new Set((await worlds.list(root, null)).flatMap(w => ['', '_nether', '_the_end'].map(y => w.name + y))), name = `${x.name.slice(0, 35)} copy`, next = this.idFor(name), port = await this.port(x.port + 1)
        return this.x.work('host', null, async ({ signal, step }) => {
            step('world')
            try {
                await worlds.copy(root, join(this.home, next, 'server'), { signal, skip: way => names.has(way.split('/')[0]) || /^(logs|crash-reports|cache)(\/|$)|^(ops|whitelist|banned-players|banned-ips|usercache)\.json$/.test(way) })
                const known = await load(join(this.folder(id), 'mods.json'))
                if (known) await save(join(this.home, next, 'mods.json'), known)
                if (!KINDS[x.kind].proxy) await properties.change(join(this.home, next, 'server'), { 'server-port': port })
                await this.keep(clean(next, { ...x, name, port, star: false, auto: false, tasks: [], instance: null, created: Date.now(), played: null, crashed: false }))
            } catch (error) { this.all.delete(next); await rm(join(this.home, next), { recursive: true, force: true }).catch(() => {}); throw error }
            return { id: next }
        }, { server: id, name: x.name })
    }

    /* ---- backups ---- */
    async backups(id) {
        const at = inside(this.folder(id), 'backups'), out = []
        for (const file of (await readdir(at).catch(() => [])).filter(x => BACKUP.test(x))) { const info = await stat(join(at, file)); out.push({ file, size: info.size, time: info.mtimeMs, why: file.slice(20, -4) }) }
        return out.sort((a, b) => b.time - a.time)
    }
    backup(id, why = 'manual') { this.get(id); return this.x.work('backup', null, job => this.save(id, why, job), { server: id, name: this.get(id).name }) }
    async save(id, why, { signal, step }) {
        const x = this.get(id), root = this.root(id), live = this.live.get(id), running = live?.state === 'running' && !KINDS[x.kind].proxy, at = inside(this.folder(id), 'backups', `${stamp()} ${why}.zip`)
        const progress = step('backup')
        // The running server writes everything down and then holds still until the copy is made
        if (running) { this.send(id, 'save-off'); const saved = this.expect(id, /^Saved the (game|world)|^Saved the game/, 60000); this.send(id, 'save-all flush'); await saved.catch(error => { if (error.code !== 'HOST_LATE') throw error }) }
        try {
            const files = await walk(root, AGAIN), { id: own, start, rules, java, ...about } = x, known = await load(join(this.folder(id), 'mods.json'))
            const size = files.reduce((sum, y) => sum + y.size, 0), room = await free(this.home)
            if (room < size) throw new LauncherError('DISK_FULL', { need: size, free: room })
            await pack(at, [{ way: NOTE, data: JSON.stringify({ format: 1, ...about }) }, ...known ? [{ way: LIST, data: JSON.stringify(known) }] : [], ...files], { signal, progress })
        } finally { if (running && this.live.get(id) === live) try { this.send(id, 'save-on') } catch { /* it stopped meanwhile */ } }
        this.emit('note', { id, what: 'backup', text: { auto: 'Backup made by the schedule', before: 'Backup made before a change' }[why] ?? 'Backup made' })
        if (why === 'auto') for (const old of (await this.backups(id)).filter(y => y.why === 'auto').slice(x.keep)) await rm(join(this.folder(id), 'backups', old.file), { force: true })
        return true
    }
    fileOf(id, file) { if (!BACKUP.test(file ?? '')) throw new LauncherError('BAD_INPUT', 'backup'); return inside(this.folder(id), 'backups', file) }
    async dropBackup(id, file) { await this.x.host.trash(this.fileOf(id, file)); return true }
    async peek(path) {
        let note = null
        await unzip(path, name => name === NOTE, (name, data) => { note = JSON.parse(data.toString('utf8')) }).catch(() => { throw new LauncherError('BACKUP_BROKEN') })
        if (note?.format !== 1) throw new LauncherError('BACKUP_BROKEN')
        const x = clean('x', { ...note, start: null })
        return { name: x.name, kind: x.kind, version: x.version, memory: x.memory, about: x.about }
    }
    async unfold(path, folder, root, signal) {
        await unzip(path, name => !AGAIN(name), async (name, data) => { if (signal?.aborted) throw cancelled(); if (name === NOTE) return; const at = name === LIST ? join(folder, 'mods.json') : inside(root, name); await mkdir(dirname(at), { recursive: true }); await save(at, data) }, { most: 2e9 }).catch(error => { throw error.code === 'CHECKSUM' || error.code?.startsWith?.('Z_') ? new LauncherError('BACKUP_BROKEN') : error })
    }
    restore(id, file) {
        this.calm(id)
        const path = this.fileOf(id, file), x = this.get(id), folder = this.folder(id), root = this.root(id)
        return this.x.work('restore', null, async job => {
            const { signal, step } = job, draft = inside(folder, `restoring-${randomBytes(3).toString('hex')}`), before = inside(folder, `replaced-${stamp()}`)
            step('world')
            const note = await this.peek(path)
            try {
                // First everything out of the file, and only when all of it is there does it take the place of the old
                await mkdir(join(draft, 'server'), { recursive: true }); await this.unfold(path, draft, join(draft, 'server'), signal)
                await this.save(id, 'before', job)
                let program = {}
                if (note.version !== x.version || note.kind !== x.kind) { const { early, ...rest } = await this.fetch(x, note.kind, note.version, job); program = rest }
                await mkdir(before, { recursive: true })
                for (const name of await readdir(root)) if (!AGAIN(name)) await rename(join(root, name), join(before, name))
                for (const name of await readdir(join(draft, 'server'))) await rename(join(draft, 'server', name), join(root, name))
                if (await stat(join(draft, 'mods.json')).then(() => true, () => false)) await rename(join(draft, 'mods.json'), join(folder, 'mods.json'))
                if (!KINDS[note.kind].proxy) await properties.change(root, { 'server-port': x.port })
                await this.keep({ ...this.get(id), ...program, crashed: false })
                await this.x.host.trash(before)
            } finally { await rm(draft, { recursive: true, force: true }).catch(() => {}) }
            return true
        }, { server: id, name: x.name })
    }

    /* ---- worlds ---- */
    async worlds(id) { const root = this.root(id); return KINDS[this.get(id).kind].proxy ? [] : worlds.list(root, (await properties.read(root))['level-name'] || 'world') }
    /* `use`, `new`, `rename`, `copy`, `delete`, `nether`, `end`. Always with the server off */
    async world(id, what, name, more) {
        this.calm(id)
        const root = this.root(id), trash = path => this.x.host.trash(path), use = level => properties.change(root, { 'level-name': level }), now = (await properties.read(root))['level-name'] || 'world', known = worlds.worldName(name)
        if (what === 'new') { if (await stat(join(root, known)).then(() => true, () => false)) throw new LauncherError('WORLD_TAKEN'); await properties.change(root, { 'level-name': known, ...cleaned({ 'level-seed': more?.seed ?? '', ...more?.type && { 'level-type': more.type } }) }); return true }
        if (!(await worlds.list(root, null)).some(x => x.name === known)) throw new LauncherError('WORLD_NONE')
        if (what === 'use') await use(known)
        else if (what === 'rename') { const to = worlds.worldName(more); await worlds.move(root, known, to); if (known === now) await use(to) }
        else if (what === 'copy') await worlds.twice(root, known)
        else if (what === 'delete') await worlds.away(root, known, trash)
        else if (what === 'nether' || what === 'end') return worlds.fresh(root, known, what, trash)
        else throw new LauncherError('BAD_INPUT', 'action')
        this.measure(id).catch(() => {})
        return true
    }
    bringWorld(id, token, zip) {
        this.calm(id)
        const path = this.chosen(token), root = this.root(id)
        return this.x.work('host', null, async ({ signal, step }) => {
            const progress = step('world'), name = zip ? await worlds.unpack(path, root, 'world', { signal }) : await worlds.bring(path, root, worlds.worldName(basename(path).replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'world'), { signal, progress })
            await properties.change(root, { 'level-name': name })
            return { name }
        }, { server: id, name: this.get(id).name })
    }
    async handWorld(id, name) {
        this.calm(id)
        const known = worlds.worldName(name), path = await this.x.host.pickSave(`${known}.zip`)
        if (!path) return false
        return this.x.work('backup', null, async ({ signal, step }) => { await worlds.hand(this.root(id), known, path, { signal, progress: step('backup') }); return true }, { server: id, name: this.get(id).name })
    }

    /* ---- mods and plugins ---- */
    shelf(id) { const { kind } = this.get(id), { addons, loaders } = KINDS[kind]; if (!addons) throw new LauncherError('BAD_INPUT', 'This server takes no mods or plugins'); return new Mods(this.x.addresses.mods, this.x.addresses.modFiles, { loaders, place: ['server', addons], type: addons === 'mods' ? 'mod' : 'plugin', server: true }) }
    game(id) { const x = this.get(id); return KINDS[x.kind].proxy ? null : x.version }
    addons(id) { return this.shelf(id).list(this.folder(id)) }
    /* Where plugins may come from, by the software that takes them. The first one is the usual one */
    places(id) { const { kind } = this.get(id); return KINDS[kind].addons !== 'plugins' ? ['modrinth'] : ['paper', 'purpur'].includes(kind) ? ['modrinth', 'hangar', 'spigot'] : ['modrinth', 'hangar'] }
    source(id, name = 'modrinth') {
        if (!this.places(id).includes(name)) throw new LauncherError('BAD_INPUT', 'source')
        const { addresses } = this.x
        return name === 'hangar' ? new Hangar(addresses.hangar, KINDS[this.get(id).kind].proxy ? 'VELOCITY' : 'PAPER') : name === 'spigot' ? new Spigot(addresses.spigot) : null
    }
    findAddons(id, words, from, place) { return (this.source(id, place) ?? this.shelf(id)).find({ version: this.game(id), words, from }) }
    addAddon(id, project, place) { this.calm(id); const shelf = this.shelf(id), other = this.source(id, place), run = more => other ? other.add(shelf, this.folder(id), project, this.game(id), more) : shelf.add(this.folder(id), project, this.game(id), more); return this.x.work('mods', null, ({ signal, step }) => run({ signal, progress: step('mods') }), { server: id, name: this.get(id).name }) }
    addonNews(id) { return this.shelf(id).news(this.folder(id), this.game(id)) }
    addAddons(id, projects) { this.calm(id); const shelf = this.shelf(id); return this.x.work('mods', null, ({ signal, step }) => shelf.addAll(this.folder(id), projects, this.game(id), { signal, progress: step('mods') }), { server: id, name: this.get(id).name }) }
    async bringAddon(id) { this.calm(id); const path = await this.x.host.pickFile('jar'); return path ? this.shelf(id).bring(this.folder(id), path) : false }
    turnAddon(id, file, on) { this.calm(id); return this.shelf(id).turn(this.folder(id), file, !!on) }
    removeAddon(id, file) { this.calm(id); return this.shelf(id).remove(this.folder(id), file) }

    /* ---- files ---- */
    async files(id, way = '') {
        const root = this.root(id), at = way ? inside(root, way) : root, out = []
        for (const one of await readdir(at, { withFileTypes: true })) { if (one.isSymbolicLink() || (!one.isFile() && !one.isDirectory())) continue; const info = await stat(join(at, one.name)).catch(() => null); if (info) out.push({ name: one.name, folder: one.isDirectory(), size: one.isDirectory() ? null : info.size, time: info.mtimeMs, text: one.isFile() && TEXTS.test(one.name) && info.size < 1e6 }) }
        return out.sort((a, b) => b.folder - a.folder || a.name.localeCompare(b.name)).slice(0, 2000)
    }
    async file(id, way) { const at = inside(this.root(id), String(way)), info = await stat(at); if (!TEXTS.test(at) || info.size >= 1e6) throw new LauncherError('BAD_INPUT', 'This file is no text'); return readFile(at, 'utf8') }
    async writeFile(id, way, value) { const at = inside(this.root(id), String(way)); if (!TEXTS.test(at) || typeof value !== 'string' || value.length > 1e6 || !(await stat(at)).isFile()) throw new LauncherError('BAD_INPUT', 'file'); if (/^eula\.txt$/i.test(basename(at))) throw new LauncherError('HOST_EULA'); await this.x.kit?.past(id, way); await save(at, value); return true }
    async dropFile(id, way) { this.calm(id); await this.x.host.trash(inside(this.root(id), String(way))); return true }

    /* ---- the game of the owner ---- */
    /* What a player needs to join: an instance with the same version, and the mods that belong on both sides */
    async needs(id) {
        const x = this.get(id), { instances } = this.x, side = KINDS[x.kind].join ?? null
        if (side === 'other' || KINDS[x.kind].proxy) return { instance: null, missing: [], plain: true }
        const own = x.instance && instances.all.get(x.instance), fits = own && own.version === x.version && !!own.loader === (side === 'fabric') ? own : null, missing = []
        if (side === 'fabric') {
            const known = await load(join(this.folder(id), 'mods.json'), {}), there = new Map(fits ? (await this.x.mods.list(instances.folder(fits.id))).map(y => [y.file, y]) : [])
            for (const mod of await this.addons(id)) {
                if (!mod.on) continue
                const place = join(this.root(id), 'mods', mod.file), only = known[mod.file]?.client === 'unsupported' || (!known[mod.file]?.client && (await readMod(place).catch(() => ({}))).side === 'server')
                if (!only && !(there.get(mod.file)?.on && there.get(mod.file).size === mod.size)) missing.push({ file: mod.file, title: mod.title ?? mod.file, size: mod.size, project: mod.project })
            }
        }
        return { instance: fits ? { id: fits.id, name: fits.name } : null, missing }
    }
    /* Start and join in one go. Nothing is added to the game before the player said yes to the list */
    async join(id, agreed) {
        const { x } = this, one = this.get(id)
        if (!x.account) throw new LauncherError('NOT_SIGNED_IN')
        x.free()
        const need = await this.needs(id)
        // Which instance fits is for the player to say then
        if (need.plain) return { choose: true }
        if (agreed !== true && (!need.instance || need.missing.length)) return { ask: need, version: one.version, fabric: KINDS[one.kind].join === 'fabric' }
        const instance = await x.work('join', need.instance?.id ?? null, async ({ signal, step }) => {
            step('host-start')
            if (!this.live.has(id)) await this.start(id)
            await this.upTo(id, signal)
            step('sync')
            let own = need.instance?.id
            if (!own) {
                const build = KINDS[one.kind].join === 'fabric' ? (/^[\w.+-]+$/.test(one.build) && one.build) || (await x.versions.fabric(one.version, signal))[0] : null
                if (KINDS[one.kind].join === 'fabric' && !build) throw new LauncherError('HOST_NONE', { name: 'Fabric', version: one.version })
                own = (await x.instances.create({ name: one.name, version: one.version, loader: build ? { kind: 'fabric', version: build } : null })).id
                await this.keep({ ...this.get(id), instance: own })
            }
            if (need.missing.length) {
                const to = x.instances.folder(own), from = await load(join(this.folder(id), 'mods.json'), {}), known = await load(join(to, 'mods.json'), {})
                await mkdir(join(to, 'minecraft', 'mods'), { recursive: true })
                for (const { file, project } of need.missing) {
                    // the same file as on the server, so both sides have the same version of it
                    for (const [old, y] of Object.entries(known)) if (project && y.project === project && old !== file) { await x.mods.remove(to, old); delete known[old] }
                    await copyFile(join(this.root(id), 'mods', file), inside(to, 'minecraft', 'mods', file)); await rm(inside(to, 'minecraft', 'mods', `${file}.disabled`), { force: true })
                    if (from[file]) known[file] = from[file]
                }
                await save(join(to, 'mods.json'), known)
            }
            return own
        }, { server: id, name: one.name })
        await x.play(instance, `127.0.0.1:${one.port}`)
        return { instance }
    }
    async upTo(id, signal, wait = 6e5) {
        const live = this.live.get(id)
        if (!live) throw new LauncherError('HOST_OFF')
        await new Promise((yes, no) => { const timer = setTimeout(() => no(new LauncherError('HOST_LATE')), wait), stop = () => no(cancelled()); signal?.addEventListener('abort', stop, { once: true }); live.running.then(yes, no).finally(() => { clearTimeout(timer); signal?.removeEventListener('abort', stop) }) })
    }
    /* Everything a friend needs in one file: the version, Fabric and the mods. His launcher takes it from there */
    async share(id) {
        const x = this.get(id)
        if (KINDS[x.kind].join !== 'fabric') throw new LauncherError('BAD_INPUT', 'Only servers with Fabric need a pack')
        const path = await this.x.host.pickSave(`${x.name.replace(/[^\p{L}\p{N} _-]/gu, '')}.mrpack`)
        if (!path) return false
        return this.x.work('mods', null, async ({ signal, step }) => { step('mods'); const mods = (await this.addons(id)).filter(y => y.on && y.client !== 'unsupported').map(y => join(this.root(id), 'mods', y.file)); return this.x.packs.share({ name: x.name, version: x.version, loader: x.build, files: mods, path, signal }) }, { server: id, name: x.name })
    }

    /* ---- by the clock ---- */
    async clock(now = Date.now()) {
        for (const x of this.all.values()) {
            const live = this.live.get(x.id)
            if (!x.tasks.length || live?.state !== 'running') continue
            for (const task of x.tasks) {
                const today = task.at && new Date(now).setHours(...task.at.split(':').map(Number), 0, 0), due = task.every ? now - Math.max(task.last ?? 0, live.ready) >= task.every * 36e5 : now >= today && now - today < 6e5 && (task.last ?? 0) < today && x.created < today
                // A backup waits until a download is done, and is made up for afterwards
                if (!due || (task.what === 'backup' && this.x.job)) continue
                await this.keep({ ...this.get(x.id), tasks: this.get(x.id).tasks.map(y => y.id === task.id ? { ...y, last: now } : y) })
                if (task.what === 'command') this.command(x.id, task.command)
                else if (task.what === 'backup') this.backup(x.id, 'auto').catch(error => this.emit('problem', plain(error)))
                else { this.command(x.id, 'say The server restarts in one minute.'); setTimeout(() => { if (this.live.get(x.id) === live) this.restart(x.id).catch(error => this.emit('problem', plain(error))) }, this.warn ?? 60000).unref?.() }
            }
        }
    }
    /* The ones that should run whenever the launcher runs, one after the other */
    async wake() { for (const x of [...this.all.values()].filter(y => y.auto && y.ready)) await this.start(x.id).then(() => this.upTo(x.id, null, 3e5)).catch(error => { this.troubles ??= new Map(); this.troubles.set(x.id, plain(known(error))); this.tell() }) }
}
