/* The add-ons of the Radhey Host panel, for the servers on this computer: Lag Analyzer, Crash Doctor, World Map, player files,
   server config, game rules, file tools, activity and more. The rules come from the theme (src/addons); here they get the
   files they look at. Everything is read from the disk or asked from the running server, nothing is made up. */
import { randomBytes } from 'node:crypto'
import { Resolver } from 'node:dns/promises'
import { copyFile, mkdir, open, readFile, readdir, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { gunzip } from 'node:zlib'
import { chooseCase, buildReport, crashFilesOf, crashFilesSince, crashTimeOf, findPluginJar, logFilesOf, runsSince, showsFreshStart, tailOf, verdictOf } from '../addons/crash/plan.js'
import { diagnose, lastErrors } from '../addons/crash/rules.js'
import { splitLines } from '../addons/crash/text.js'
import { scanLog, toBuckets } from '../addons/lag/logscan.js'
import { judge } from '../addons/lag/measure.js'
import { FILE_PATHS, RULE_COUNT, auditSettings, writeSetting } from '../addons/lag/rules.js'
import { at as within, num, readNbt, str, toPlain } from '../addons/lib/nbt.js'
import { readAdvancements, readPlayerFile, readStats } from '../addons/players/profile.js'
import { download } from './download.js'
import { LauncherError, cancelled } from './errors.js'
import { hashOf, inside, load, save } from './files.js'
import { PLAYER, RULES } from './hosting.js'
import { Mods } from './mods.js'
import { request } from './net.js'
import { pack, walk } from './pack.js'
import * as properties from './properties.js'
import { ping } from './servers.js'
import { KINDS } from './software.js'
import { compare } from './versions.js'
import * as worlds from './worlds.js'
import { unzip } from './zip.js'

const MB = 1048576, open_ = promisify(gunzip)
const REGION = /^r\.(-?\d{1,7})\.(-?\d{1,7})\.mca$/, UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const there = path => stat(path).then(() => true, () => false)
/* The files of a folder the way the rules of the theme want them */
const listing = async path => (await Promise.all((await readdir(path, { withFileTypes: true }).catch(() => [])).filter(x => x.isFile()).map(async x => { const info = await stat(join(path, x.name)).catch(() => null); return info && { name: x.name, isFile: true, size: info.size, modifiedAt: info.mtimeMs } }))).filter(Boolean)
const folders = async path => (await readdir(path, { withFileTypes: true }).catch(() => [])).filter(x => x.isDirectory()).map(x => x.name)
/* The last part of a file that may be very long, from the start of a line on */
const ending = async (path, most) => {
    const file = await open(path, 'r')
    try { const { size } = await file.stat(), from = Math.max(0, size - most), data = Buffer.alloc(size - from); await file.read(data, 0, data.length, from); const text = data.toString('utf8'); return from ? text.slice(text.indexOf('\n') + 1) : text } finally { await file.close() }
}
const short = value => { const x = String(value ?? ''); return x === '-1' ? 'the_nether' : x === '1' ? 'the_end' : !x || x === '0' ? 'overworld' : x.replace(/^minecraft:/, '') }
/* A file or folder somebody makes. A dot in front is allowed, a way to another folder is not */
export const fileName = value => { const name = String(value ?? '').trim(); if (!/^[^\\/:*?"<>|\p{Cc}]{1,120}$/u.test(name) || /^\.{1,2}$|[. ]$/.test(name) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) throw new LauncherError('FILE_NAME'); return name }
// The EULA is agreed to with the box that shows its text, never by a file that is slipped in
const free_ = name => { if (/^eula\.txt$/i.test(name)) throw new LauncherError('HOST_EULA'); return name }
const TONES = ['blue', 'green', 'orange', 'red', 'purple', 'grey']
const PAGE = /^https:\/\/spark\.lucko\.me\/[A-Za-z0-9]{4,40}$/

/* What the activity log says about something that was done in the launcher: name of the call → words, or null for nothing */
const DIARY = {
    command: ([, text]) => ['command', String(text ?? '').slice(0, 200)], player: ([, name, what]) => ['player', `${{ op: 'Made operator', deop: 'No operator any more', kick: 'Kicked', ban: 'Banned', unban: 'Unbanned', white: 'Put on the list', unwhite: 'Taken off the list', tell: 'Message to', to: 'Teleported', gamemode: 'New game mode for' }[what] ?? what} ${name}`],
    whitelist: ([, on]) => ['settings', on ? 'Only players on the list may join' : 'Everybody may join'], change: ([, patch]) => { const keys = [...Object.keys(patch ?? {}).filter(x => x !== 'settings' && x !== 'star'), ...Object.keys(patch?.settings ?? {})]; return keys.length ? ['settings', `Changed ${keys.join(', ')}`] : null },
    reinstall: ([, wish], out, one) => ['software', `Installed ${one.software ?? one.kind} ${one.version}`], restore: ([, file]) => ['backup', `Went back to the backup of ${String(file).slice(0, 16)}`], dropBackup: ([, file]) => ['backup', `Deleted the backup of ${String(file).slice(0, 16)}`],
    world: ([, what, name]) => ['world', `${{ new: 'New world', use: 'Now uses', rename: 'Renamed', copy: 'Copied', delete: 'Deleted', nether: 'New Nether for', end: 'New End for' }[what] ?? what} ${name}`], bringWorld: (a, out) => ['world', `Brought in ${out?.name}`], worldFrom: (a, out) => ['world', `Brought in ${out?.name}`],
    addAddon: (a, out) => ['add-on', `Added ${[out].flat().join(', ')}`], addAddons: (a, out) => ['add-on', `Added ${out?.added?.join(', ')}`], bringAddon: (a, out) => out ? ['add-on', `Added ${out}`] : null, removeAddon: ([, file]) => ['add-on', `Removed ${file}`], turnAddon: ([, file, on]) => ['add-on', `${on ? 'Switched on' : 'Switched off'} ${file}`],
    addPack: (a, out) => ['add-on', `Added ${[out].flat().join(', ')}`], bringPack: (a, out) => out ? ['add-on', `Added ${out}`] : null, removePack: ([, file]) => ['add-on', `Removed ${file}`], turnPack: ([, file, on]) => ['add-on', `${on ? 'Switched on' : 'Switched off'} ${file}`], switchOff: (a, out) => ['add-on', `Switched off ${out}`],
    writeFile: ([, way]) => ['file', `Saved ${way}`], dropFile: ([, way]) => ['file', `Deleted ${way}`], fresh: ([, way, name]) => ['file', `Made ${way ? `${way}/` : ''}${name}`], rename: ([, way, name]) => ['file', `Renamed ${way} to ${name}`], twice: ([, way]) => ['file', `Copied ${way}`], unfold: ([, way]) => ['file', `Unpacked ${way}`], fold: ([, way]) => ['file', `Packed ${way}`], bring: (a, out) => out ? ['file', `Copied ${out} from this PC`] : null, link: (a, out) => ['file', `Downloaded ${out}`],
    setConfig: ([, changes]) => ['settings', `Changed ${Object.keys(changes ?? {}).join(', ')}`], setLag: (a, out) => ['settings', `Lag Analyzer changed ${out?.join(', ')}`], setRule: ([, name, value]) => ['settings', `Game rule ${name} is ${value}`], setIcon: () => ['settings', 'New server icon'], dropIcon: () => ['settings', 'Server icon removed'],
}

export class Kit {
    constructor(host) {
        this.host = host; this.x = host.x; this.books = new Map()
        host.on('note', ({ id, what, text }) => this.write(id, what, text).catch(() => {}))
    }
    at(id, way = '') { return way ? inside(this.host.root(id), String(way)) : this.host.root(id) }
    async level(id) { return worlds.worldName((await properties.read(this.host.root(id)))['level-name'] || 'world') }

    /* ---- activity: what was done, and what happened by itself ---- */
    write(id, what, text) {
        const next = (this.books.get(id) ?? Promise.resolve()).then(async () => {
            if (!this.host.all.has(id)) return
            const at = inside(this.host.folder(id), 'activity.json'), all = await load(at, [])
            await save(at, JSON.stringify([...Array.isArray(all) ? all : [], { time: Date.now(), what, text: String(text).slice(0, 300) }].slice(-600)))
        })
        this.books.set(id, next.catch(() => {}))
        return next
    }
    done(name, args, out) {
        if (out === undefined || out === false || !this.host.all.has(args[0])) return
        const one = this.host.get(args[0]), found = DIARY[name]?.(args, out, { ...one, software: KINDS[one.kind].name })
        if (found) this.write(args[0], ...found).catch(() => {})
    }
    async activity(id) { this.host.get(id); await this.books.get(id); const all = await load(inside(this.host.folder(id), 'activity.json'), []); return (Array.isArray(all) ? all : []).reverse() }

    /* ---- Lag Analyzer ---- */
    async texts(id) {
        const out = {}
        for (const [file, way] of Object.entries(FILE_PATHS)) { const text = await readFile(this.at(id, way.slice(1)), 'utf8').catch(() => undefined); if (text !== undefined) out[file] = text }
        return out
    }
    async lag(id) {
        const text = await ending(this.at(id, 'logs/latest.log'), 8 * MB).catch(() => null), scan = text === null ? null : scanLog(text)
        return { ...auditSettings(await this.texts(id)), rules: RULE_COUNT, log: scan && { count: scan.events.length, worst: scan.worst, lostMs: scan.lostMs, start: scan.start, end: scan.end, buckets: toBuckets(scan, 40) }, spark: await this.spark(id) }
    }
    /* Only values the check itself suggests are written, and only where the value is still the one that was judged */
    async setLag(id, wanted) {
        this.host.calm(id)
        const texts = await this.texts(id), { findings } = auditSettings(texts), done = []
        for (const x of findings.filter(y => (Array.isArray(wanted) ? wanted : []).includes(y.id))) {
            const next = writeSetting(texts[x.file], { file: x.file, path: x.path }, x.suggested)
            if (next === null) continue
            texts[x.file] = next; done.push(x)
        }
        for (const file of new Set(done.map(x => x.file))) { await this.past(id, FILE_PATHS[file].slice(1)); await save(this.at(id, FILE_PATHS[file].slice(1)), texts[file]) }
        if (!done.length) throw new LauncherError('BAD_INPUT', 'Nothing of this can be changed')
        return done.map(x => x.key)
    }
    async lagNow(id) {
        const one = this.host.get(id), live = this.host.live.get(id), now = await this.host.speed(id)
        if (!now) return null
        // A Java program needs about a quarter more than the memory it was given for the game
        const about = { tps: now.rates?.map(x => x.tps) ?? (now.tps === null ? null : [now.tps]), mspt: now.table ?? null, memoryBytes: live?.used ?? null, memoryLimitBytes: one.memory * MB * 1.25, cpu: live?.cpu ?? null, cpuLimit: 100 }
        return { ...judge(about), rates: now.rates ?? null, table: now.whole ? now.table : null, mspt: now.mspt, cpu: about.cpu, memory: about.memoryBytes, players: live?.players.size ?? 0 }
    }
    /* spark comes with Paper from 1.21 on, or as a plugin or mod */
    async spark(id) { const { kind, version } = this.host.get(id); if (['paper', 'purpur', 'folia'].includes(kind) && compare(version, '1.21') >= 0) return true; const { addons } = KINDS[kind]; return !!addons && (await readdir(this.at(id, addons)).catch(() => [])).some(x => /^spark(?:[-_. ][-_. \w+()]*)?\.jar$/i.test(x)) }
    async profile(id) {
        const { host } = this
        if (host.live.get(id)?.state !== 'running') throw new LauncherError('HOST_OFF')
        if (this.profiling) throw new LauncherError('BUSY')
        this.profiling = id
        try {
            const link = host.expect(id, /^(?:\[[^\]]{1,6}\]\s*)?(https:\/\/spark\.lucko\.me\/[A-Za-z0-9]{4,40})\s*$/, this.sparkWait ?? 90000), refused = host.expect(id, /^Unknown (or incomplete )?command/i, 4000).then(() => { throw new LauncherError('SPARK_NONE') }, () => new Promise(() => {}))
            link.catch(() => {})
            host.command(id, 'spark profiler start --timeout 30')
            this.pages ??= new Map()
            const [, url] = await Promise.race([link, refused])
            this.pages.set(id, url)
            return url
        } finally { this.profiling = null }
    }
    showProfile(id) { const url = this.pages?.get(id); if (!PAGE.test(url ?? '')) throw new LauncherError('BAD_INPUT', 'profile'); this.x.host.browse(url); return true }

    /* ---- Crash Doctor ---- */
    async crash(id, wanted) {
        const { host } = this, one = host.get(id), root = host.root(id), files = crashFilesOf(await listing(root), await listing(join(root, 'crash-reports'))), logs = logFilesOf(await listing(join(root, 'logs')))
        const source = async (kind, name, at, finished) => {
            const path = inside(root, name), raw = await readFile(path).then(x => name.endsWith('.gz') ? open_(x, { maxOutputLength: 48 * MB }) : x), { bytes, first } = tailOf(raw, 3 * MB), found = splitLines(Buffer.from(bytes).toString('utf8'))
            return { id: `/${name}`, kind, name, path: `/${name}`, lines: found.lines, first: first + found.first - 1, at, finished }
        }
        const from = file => source(file.kind, file.name, file.at, true).catch(() => null)
        const recent = crashFilesSince(files, runsSince(logs.earlier, false)).slice(0, 2), on = host.live.has(id), latest = logs.latest && logs.latest.size <= 48 * MB && logs.latest.size > 0 ? await source('log', 'logs/latest.log', logs.latest.modifiedAt, !on).catch(() => null) : null
        const sources = (await Promise.all(recent.map(from))).filter(Boolean)
        if (latest) {
            sources.push(latest)
            // A log is cut at midnight. Then the reason may stand in the one before
            const before = logs.earlier[0]
            if (before && before.size <= MB / 2 && !showsFreshStart(latest.lines)) { const old = await source('log', `logs/${before.name}`, before.modifiedAt, true).catch(() => null); if (old) sources.push(old) }
        }
        // A server that died before its first log line only spoke to the console
        const said = host.console(id).filter(x => x.level !== 'own' && x.level !== 'note').map(x => x.text)
        if (said.length && (!latest || latest.at < (one.played ?? 0))) sources.push({ id: 'console', kind: 'console', name: 'Console', path: null, lines: said, first: 1, at: null, finished: !on })
        const crashed = one.crashed || recent.length > 0, live = diagnose(sources), choice = files.some(x => x.id === wanted) || wanted === 'live' ? wanted : chooseCase(live, crashed, files.filter(x => !recent.includes(x)))
        const file = files.find(x => x.id === choice), used = file ? [await from(file)].filter(Boolean) : sources, found = file ? diagnose(used) : live, verdict = verdictOf(found, !!file || crashed), loose = lastErrors(used).excerpts
        const { addons } = KINDS[one.kind], names = addons ? await readdir(join(root, addons)).catch(() => []) : [], time = crashTimeOf(found[0] ?? null, used, null)
        const report = buildReport({ server: one.name, status: on ? 'Running' : 'Offline', subject: file ? file.name : 'the last run', sources: used.map(x => x.name), crashedAt: time ? new Date(time).toISOString() : null, verdict, diagnoses: found, signals: { crashed: false, exitCode: null, outOfMemory: null }, loose })
        return {
            choice: file ? file.id : 'live', files: files.map(({ id: at, name, size, at: when }) => ({ id: at, name, size, at: when })), read: used.map(x => ({ name: x.name, lines: x.lines.length })), crashed, time, report,
            verdict: verdict.kind, loose, found: found.map(x => ({ ...x, actions: x.actions.map(y => y.kind === 'disable-plugin' ? { ...y, jar: findPluginJar(y.plugin, y.file, names) } : y) })),
        }
    }
    async switchOff(id, plugin, hint) {
        this.host.calm(id)
        const { addons } = KINDS[this.host.get(id).kind], { state, file } = findPluginJar(String(plugin ?? ''), hint ? String(hint) : undefined, addons ? await readdir(this.at(id, addons)).catch(() => []) : [])
        if (state !== 'on') throw new LauncherError('MOD_LOST')
        await this.host.shelf(id).turn(this.host.folder(id), file, false)
        return file
    }

    /* ---- World Map ---- */
    async regions(id, base) {
        const root = this.host.root(id), out = [], inner = await folders(join(root, base)), look = async (dimension, way) => {
            const files = (await listing(join(root, way))).flatMap(x => { const at = REGION.exec(x.name); return at && x.size > 8192 ? [{ name: x.name, x: Number(at[1]), z: Number(at[2]), size: x.size, time: x.modifiedAt }] : [] })
            if (files.length) out.push({ dimension, way, regions: files })
        }
        if (inner.includes('region')) await look('overworld', `${base}/region`)
        if (inner.includes('DIM-1')) await look('the_nether', `${base}/DIM-1/region`)
        if (inner.includes('DIM1')) await look('the_end', `${base}/DIM1/region`)
        if (inner.includes('dimensions')) for (const space of (await folders(join(root, base, 'dimensions'))).slice(0, 8)) for (const name of (await folders(join(root, base, 'dimensions', space))).slice(0, 16)) await look(short(`${space}:${name}`), `${base}/dimensions/${space}/${name}/region`)
        return out
    }
    async map(id, wish) {
        const root = this.host.root(id), now = await this.level(id), all = (await worlds.list(root, null)).map(x => x.name), world = wish && all.includes(wish) ? wish : now, order = ['overworld', 'the_nether', 'the_end']
        // Paper keeps the Nether and the End of a world in folders next to it
        const parts = (await Promise.all([world, `${world}_nether`, `${world}_the_end`].map(async (base, i) => (await this.regions(id, base)).filter(x => !i || x.dimension !== 'overworld')))).flat()
        const best = new Map(); for (const x of parts) if ((best.get(x.dimension)?.regions.length ?? 0) < x.regions.length) best.set(x.dimension, x)
        const root_ = await this.tree(join(root, world, 'level.dat')), data = root_ && within(root_, 'Data'), pos = data && toPlain(within(data, 'spawn.pos'))
        const spawn = pos?.length === 3 ? { x: Number(pos[0]), y: Number(pos[1]), z: Number(pos[2]), dimension: short(str(data, 'spawn.dimension')) } : data && within(data, 'SpawnX') ? { x: num(data, 'SpawnX'), y: num(data, 'SpawnY'), z: num(data, 'SpawnZ'), dimension: 'overworld' } : null
        const wide = data ? num(data, 'BorderSize') || num(data, 'world_border.size') : 0
        return {
            world, now, worlds: all, spawn, border: wide > 0 && wide < 5e7 ? { size: wide, x: num(data, 'BorderCenterX') || num(data, 'world_border.center_x'), z: num(data, 'BorderCenterZ') || num(data, 'world_border.center_z') } : null,
            places: [...best.values()].sort((a, b) => (order.indexOf(a.dimension) + 9) % 9 - (order.indexOf(b.dimension) + 9) % 9), players: await this.spots(id, world), markers: (await this.markers(id)).filter(x => x.world === world),
        }
    }
    async tree(path) { try { return await readNbt(new Uint8Array(await readFile(path))) } catch { return null } }
    async region(id, way, name) {
        const x = /^(.+)\/region$/.exec(String(way)), at = x && inside(this.host.root(id), String(way), String(name))
        if (!x || !REGION.test(name)) throw new LauncherError('BAD_INPUT', 'region')
        if ((await stat(at)).size > 128 * MB) throw new LauncherError('BAD_INPUT', 'This part of the world is too large')
        return new Uint8Array(await readFile(at))
    }
    async names(id) {
        const known = await load(join(this.host.root(id), 'usercache.json'), []).catch(() => []), seen = await load(inside(this.host.folder(id), 'players.json'), {}), out = new Map()
        for (const [name, x] of Object.entries(seen)) if (x?.uuid) out.set(String(x.uuid).toLowerCase(), name)
        if (Array.isArray(known)) for (const x of known) if (x?.uuid && x.name) out.set(String(x.uuid).toLowerCase(), String(x.name).slice(0, 17))
        return out
    }
    async playerFolder(id, world) { const root = this.host.root(id); for (const [data, stats, done] of [['playerdata', 'stats', 'advancements'], ['players/data', 'players/stats', 'players/advancements']]) if (await there(join(root, world, data))) return { data: join(root, world, data), stats: join(root, world, stats), done: join(root, world, done) }; return null }
    async spots(id, world) {
        const at = await this.playerFolder(id, world)
        if (!at) return []
        const names = await this.names(id), files = (await listing(at.data)).filter(x => UUID.test(x.name.slice(0, -4)) && x.name.endsWith('.dat') && x.size < 16 * MB).sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, 80), online = this.host.live.get(id)?.players
        return (await Promise.all(files.map(async x => {
            const uuid = x.name.slice(0, -4).toLowerCase(), root = await this.tree(join(at.data, x.name))
            if (!root) return null
            const found = readPlayerFile(root), name = names.get(uuid) ?? found.name ?? uuid.slice(0, 8), place = y => y && { ...y, dimension: short(y.dimension) }
            return { uuid, name, online: !!online?.has(name), at: x.modifiedAt, place: place(found.place), death: place(found.lastDeath) }
        }))).filter(x => x?.place)
    }
    async markers(id) { const all = await load(inside(this.host.folder(id), 'map.json'), []); return Array.isArray(all) ? all.filter(x => x && typeof x.name === 'string' && Number.isFinite(x.x) && Number.isFinite(x.z)) : [] }
    async marker(id, wish = {}) {
        const all = await this.markers(id), left = all.filter(x => x.id !== wish.id)
        if (!wish.gone) {
            const { x, z } = wish, name = String(wish.name ?? '').replace(/[\p{Cc}]/gu, ' ').trim().slice(0, 40)
            if (!name || !Number.isInteger(x) || !Number.isInteger(z) || Math.abs(x) > 3e7 || Math.abs(z) > 3e7 || left.length >= 300) throw new LauncherError('BAD_INPUT', 'marker')
            left.push({ id: /^[0-9a-f]{8}$/.test(wish.id ?? '') ? wish.id : randomBytes(4).toString('hex'), name, x, z, world: worlds.worldName(wish.world), dimension: String(wish.dimension ?? 'overworld').slice(0, 80), tone: TONES.includes(wish.tone) ? wish.tone : 'blue' })
        }
        await save(inside(this.host.folder(id), 'map.json'), left)
        return left
    }

    /* ---- one player: what he carries, how he feels, what he did ---- */
    async profileOf(id, name) {
        if (!PLAYER.test(name ?? '')) throw new LauncherError('BAD_INPUT', 'player')
        const at = await this.playerFolder(id, await this.level(id)), low = name.toLowerCase(), uuids = [...await this.names(id)].filter(([, x]) => x.toLowerCase() === low).map(([x]) => x)
        const own = (await this.host.players(id)).players.find(x => x.name === name)?.uuid?.toLowerCase()
        if (own && UUID.test(own)) uuids.unshift(own)
        for (const uuid of at ? uuids : []) {
            const info = await stat(join(at.data, `${uuid}.dat`)).catch(() => null), root = info && await this.tree(join(at.data, `${uuid}.dat`))
            if (!root) continue
            const file = readPlayerFile(root), place = x => x && { ...x, dimension: short(x.dimension) }
            return { uuid, at: info.mtimeMs, file: { ...file, place: place(file.place), spawn: place(file.spawn), lastDeath: place(file.lastDeath) }, stats: readStats(await load(join(at.stats, `${uuid}.json`)).catch(() => null)), advancements: readAdvancements(await load(join(at.done, `${uuid}.json`)).catch(() => null)) }
        }
        return null
    }
    /* The running server writes everything down, so that the files are of this moment */
    async refresh(id) { const { host } = this; if (host.live.get(id)?.state !== 'running') return false; const saved = host.expect(id, /^Saved the (game|world)/, 30000); host.send(id, 'save-all'); await saved; return true }

    /* ---- Server Config: every line of server.properties ---- */
    async config(id) { const one = this.host.get(id); if (KINDS[one.kind].proxy) throw new LauncherError('BAD_INPUT', 'A proxy has no server.properties'); return { values: await properties.read(this.host.root(id)), version: /^[\d.]+$/.test(one.version) ? one.version : null } }
    async setConfig(id, changes = {}) {
        this.host.calm(id)
        const mine = {}, rest = {}
        for (const [key, value] of Object.entries(changes)) {
            if (!/^[\w.-]{1,80}$/.test(key) || typeof value !== 'string' || value.length > 4000 || (key !== 'motd' && /[\r\n]/.test(value))) throw new LauncherError('BAD_INPUT', key.slice(0, 80))
            // The port has its place in the settings, where the launcher sees whether it is free. Accounts are always checked
            if (key === 'server-port' || key === 'online-mode') throw new LauncherError('BAD_INPUT', key)
            if (key === 'level-name') rest[key] = worlds.worldName(value)
            else if (Object.hasOwn(RULES, key)) { if (/^(true|false)$/i.test(value)) mine[key] = /^true$/i.test(value); else try { RULES[key](value); mine[key] = value } catch { rest[key] = value } }
            else rest[key] = value
        }
        await this.past(id, 'server.properties')
        if (Object.keys(rest).length) await properties.change(this.host.root(id), rest)
        if (Object.keys(mine).length) await this.host.change(id, { settings: mine })
        return true
    }
    async icon(id) { const data = await readFile(this.at(id, 'server-icon.png')).catch(() => null); return data && data.length < MB ? `data:image/png;base64,${data.toString('base64')}` : null }
    async setIcon(id, value) {
        const data = Buffer.from(String(value ?? '').replace(/^data:image\/png;base64,/, ''), 'base64')
        // The game takes exactly this size and nothing else
        if (data.length < 33 || data.length > MB / 4 || data.toString('latin1', 1, 4) !== 'PNG' || data.readUInt32BE(16) !== 64 || data.readUInt32BE(20) !== 64) throw new LauncherError('ICON_BAD')
        await save(this.at(id, 'server-icon.png'), data)
        return true
    }
    async dropIcon(id) { const at = this.at(id, 'server-icon.png'); if (!await there(at)) return false; await this.x.host.trash(at); return true }

    /* ---- game rules of the world in use ---- */
    async rules(id) {
        const one = this.host.get(id), base = join(this.host.root(id), await this.level(id)), out = new Map()
        for (const file of [join(base, 'level.dat'), join(base, 'data', 'minecraft', 'game_rules.dat')]) {
            const root = await this.tree(file)
            for (const way of root ? [['Data', 'GameRules'], ['Data', 'game_rules'], ['data', 'game_rules'], ['data', 'rules'], ['data']] : []) {
                const found = toPlain(within(root, way)), list = found && typeof found === 'object' && !Array.isArray(found) ? Object.entries(found).filter(([k]) => k !== 'DataVersion') : []
                if (!list.length || list.some(([, x]) => !['string', 'number', 'bigint', 'boolean'].includes(typeof x))) continue
                const bytes = within(root, way).value
                for (const [key, x] of list) { const yes = bytes[key]?.type === 1 ? !!Number(x) : /^(true|false)$/.test(String(x)) ? String(x) === 'true' : null; out.set(key.replace(/^minecraft:/, ''), { name: key.replace(/^minecraft:/, ''), value: yes === null ? String(x) : String(yes), kind: yes !== null ? 'bool' : /^-?\d+$/.test(String(x)) ? 'number' : 'text' }) }
                break
            }
        }
        // What waits for the next start counts already
        for (const [name, value] of Object.entries(one.rules ?? {})) out.set(name, { name, value: String(value), kind: /^(true|false)$/.test(value) ? 'bool' : 'number', waits: true })
        return [...out.values()].sort((a, b) => a.name.localeCompare(b.name))
    }
    async setRule(id, name, value) {
        if (!/^\w{1,60}$/.test(name ?? '') || !/^(true|false|-?\d{1,10})$/.test(String(value))) throw new LauncherError('BAD_INPUT', 'rule')
        const { host } = this, one = host.get(id)
        if (host.live.get(id)?.state === 'running') host.command(id, `gamerule ${name} ${value}`)
        else await host.keep({ ...one, rules: { ...one.rules, [name]: String(value) } })
        return true
    }

    /* ---- files ---- */
    async find(id, words) {
        const wanted = String(words ?? '').trim().toLowerCase()
        if (wanted.length < 2) return []
        return (await walk(this.host.root(id), way => /^(libraries|versions|cache|\.fabric|\.quilt)(\/|$)/.test(way))).filter(x => basename(x.way).toLowerCase().includes(wanted)).slice(0, 300).map(({ way, size, time }) => ({ way, size, time }))
    }
    async fresh(id, way, name, folder) {
        const at = inside(this.at(id, way), free_(fileName(name)))
        if (await there(at)) throw new LauncherError('FILE_TAKEN')
        if (folder) await mkdir(at); else await save(at, '')
        return true
    }
    async rename(id, way, name) {
        this.host.calm(id)
        const from = this.at(id, String(way)), to = join(dirname(from), free_(fileName(name)))
        if (from.toLowerCase() !== to.toLowerCase() && await there(to)) throw new LauncherError('FILE_TAKEN')
        await rename(from, to)
        return true
    }
    async spare(folder, name) { const [, base, end] = /^(.+?)(\.[^.]{1,10})?$/.exec(name); for (let i = 1; ; i++) { const next = i === 1 ? name : `${base} ${i}${end ?? ''}`; if (!await there(join(folder, next))) return next } }
    async twice(id, way) {
        const from = this.at(id, String(way)), [, base, end] = /^(.+?)(\.[^.]{1,10})?$/.exec(basename(from)), folder = (await stat(from)).isDirectory(), name = await this.spare(dirname(from), folder ? `${basename(from)} copy` : `${base} copy${end ?? ''}`)
        if (folder) await worlds.copy(from, join(dirname(from), name)); else await copyFile(from, join(dirname(from), name))
        return name
    }
    fold(id, way) {
        const from = this.at(id, String(way)), one = this.host.get(id)
        return this.x.work('backup', null, async ({ signal, step }) => {
            const progress = step('pack-files'), info = await stat(from), name = basename(from), to = await this.spare(dirname(from), `${name}.zip`)
            const files = info.isDirectory() ? (await walk(from, x => /(^|\/)session\.lock$/.test(x))).map(x => ({ ...x, way: `${name}/${x.way}` })) : [{ way: name, path: from, size: info.size, time: info.mtimeMs }]
            if (!files.length) throw new LauncherError('BAD_INPUT', 'This folder is empty')
            await pack(join(dirname(from), to), files, { signal, progress })
            return to
        }, { server: id, name: one.name })
    }
    unfold(id, way) {
        this.host.calm(id)
        const from = this.at(id, String(way)), one = this.host.get(id)
        if (!/\.(zip|jar|mrpack)$/i.test(from)) throw new LauncherError('BAD_INPUT', 'This is no zip file')
        return this.x.work('backup', null, async ({ signal, step }) => {
            step('unpack-files')
            const to = await this.spare(dirname(from), basename(from).replace(/\.[^.]+$/, '')), root = join(dirname(from), to)
            try { await mkdir(root); await unzip(from, () => true, async (name, data) => { if (signal.aborted) throw cancelled(); const at = inside(root, name); await mkdir(dirname(at), { recursive: true }); await save(at, data) }, { most: 2e9 }) }
            catch (error) { await rm(root, { recursive: true, force: true }); throw error }
            return to
        }, { server: id, name: one.name })
    }
    /* A file from anywhere on this computer. It is copied, the original stays */
    async bring(id, way = '') {
        this.host.get(id)
        const path = await this.x.host.pickFile('file')
        if (!path) return false
        const folder = this.at(id, way), name = await this.spare(folder, free_(fileName(basename(path))))
        await copyFile(path, join(folder, name))
        return name
    }
    link(id, way, address) {
        const one = this.host.get(id), folder = this.at(id, way)
        return this.x.work('mods', null, async ({ signal, step }) => { step('mods'); const { url, name } = await this.named(address, signal), to = await this.spare(folder, free_(name)); await download([{ url, path: inside(folder, to) }], { root: folder, signal, progress: step('fetch-file') }); return to }, { server: id, name: one.name })
    }
    /* What a download will be called: its own name, or the end of its address */
    async named(address, signal) {
        let url
        try { url = new URL(String(address).trim()) } catch { throw new LauncherError('LINK_BAD') }
        if (url.protocol !== 'https:' && url.hostname !== '127.0.0.1') throw new LauncherError('LINK_BAD')
        const answer = await request(url.href, { method: 'HEAD', signal }).catch(() => null), says = answer?.ok && answer.headers.get('content-disposition')
        const word = says && (/filename\*=(?:UTF-8'')?"?([^";]+)/i.exec(says)?.[1] ?? /filename="?([^";]+)/i.exec(says)?.[1])
        let name = word || basename(new URL(answer?.url || url.href).pathname) || 'download'
        try { name = decodeURIComponent(name) } catch { /* it stays as it is */ }
        return { url: url.href, name: fileName(name.replace(/[\\/:*?"<>|]/g, '-').slice(0, 120) || 'download') }
    }
    worldFrom(id, address) {
        this.host.calm(id)
        const one = this.host.get(id), root = this.host.root(id), draft = join(this.host.folder(id), `link-${randomBytes(3).toString('hex')}.zip`)
        return this.x.work('host', null, async ({ signal, step }) => {
            step('world')
            const { url, name } = await this.named(address, signal)
            try {
                await download([{ url, path: draft }], { root, signal, progress: step('fetch-file') })
                step('world')
                const world = await worlds.unpack(draft, root, worlds.worldName(name.replace(/\.zip$/i, '').replace(/[^\p{L}\p{N} _-]/gu, ' ').trim().slice(0, 50) || 'world'), { signal }).catch(error => { throw error.code === 'CHECKSUM' ? new LauncherError('WORLD_NONE') : error })
                await properties.change(root, { 'level-name': world })
                return { name: world }
            } finally { await rm(draft, { force: true }) }
        }, { server: id, name: one.name })
    }
    /* What stood in a text file before it was changed: the last twenty times */
    shelfOf(id, way) { return join(this.host.folder(id), 'history', hashOf(String(way).replace(/\\/g, '/').toLowerCase()).slice(0, 16)) }
    async past(id, way) {
        const text = await readFile(this.at(id, String(way)), 'utf8').catch(() => null), folder = this.shelfOf(id, way), kept = await this.versions(id, way)
        if (text === null || text.length > 1e6 || (kept[0] && await this.version(id, way, kept[0].time) === text)) return
        await save(join(folder, `${Date.now()}.txt`), text)
        for (const old of kept.slice(19)) await rm(join(folder, `${old.time}.txt`), { force: true })
    }
    async versions(id, way) { return (await listing(this.shelfOf(id, way))).filter(x => /^\d+\.txt$/.test(x.name)).map(x => ({ time: Number(x.name.slice(0, -4)), size: x.size })).sort((a, b) => b.time - a.time) }
    version(id, way, time) { if (!Number.isInteger(time)) throw new LauncherError('BAD_INPUT', 'time'); return readFile(join(this.shelfOf(id, way), `${time}.txt`), 'utf8') }

    /* ---- data packs of the world in use ---- */
    async packs(id) { const one = this.host.get(id); if (KINDS[one.kind].proxy) throw new LauncherError('BAD_INPUT', 'A proxy has no world'); return new Mods(this.x.addresses.mods, this.x.addresses.modFiles, { loaders: ['datapack'], place: ['server', await this.level(id), 'datapacks'], type: 'datapack', server: true, book: 'datapacks.json', ext: 'zip' }) }
    async listPacks(id) { return (await this.packs(id)).list(this.host.folder(id)) }
    async findPacks(id, words, from) { return (await this.packs(id)).find({ version: this.host.get(id).version, words, from }) }
    async addPack(id, project) { this.host.calm(id); const shelf = await this.packs(id), one = this.host.get(id); return this.x.work('mods', null, ({ signal, step }) => shelf.add(this.host.folder(id), project, one.version, { signal, progress: step('mods') }), { server: id, name: one.name }) }
    async bringPack(id) { this.host.calm(id); const path = await this.x.host.pickFile('world-zip'); return path ? (await this.packs(id)).bring(this.host.folder(id), path) : false }
    async turnPack(id, file, on) { this.host.calm(id); return (await this.packs(id)).turn(this.host.folder(id), file, !!on) }
    async removePack(id, file) { this.host.calm(id); return (await this.packs(id)).remove(this.host.folder(id), file) }

    /* ---- names on the internet ---- */
    async dns(value) {
        const name = String(value ?? '').trim().toLowerCase().replace(/\.$/, '')
        if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(name)) throw new LauncherError('DOMAIN_BAD')
        const ask = this.resolver ?? new Resolver({ timeout: 4000, tries: 2 }), none = ['ENODATA', 'ENOTFOUND', 'NXDOMAIN', 'ESERVFAIL', 'EREFUSED'], get = run => run.catch(error => { if (none.includes(error.code)) return []; throw new LauncherError('OFFLINE', String(error.message)) })
        const [a, aaaa, cname, srv] = await Promise.all([get(ask.resolve4(name)), get(ask.resolve6(name)), get(ask.resolveCname(name)), get(ask.resolveSrv(`_minecraft._tcp.${name}`))])
        const answers = a.length || aaaa.length || srv.length ? await ping(name, { wait: 4000 }).catch(() => null) : null
        return { name, a, aaaa, cname, srv: srv.map(x => ({ name: x.name, port: x.port })), online: answers ? { players: answers.players, most: answers.most, version: answers.version } : null }
    }

    /* ---- how it is started ---- */
    startLine(id) { const one = this.host.get(id); if (!one.start) return null; return this.host.line(one) }
}

/* What the screens may ask of the add-ons */
export const KIT = ['activity', 'lag', 'setLag', 'lagNow', 'profile', 'showProfile', 'crash', 'switchOff', 'map', 'region', 'marker', 'profileOf', 'refresh', 'config', 'setConfig', 'icon', 'setIcon', 'dropIcon', 'rules', 'setRule', 'find', 'fresh', 'rename', 'twice', 'fold', 'unfold', 'bring', 'link', 'worldFrom', 'versions', 'version', 'listPacks', 'findPacks', 'addPack', 'bringPack', 'turnPack', 'removePack', 'dns', 'startLine']
