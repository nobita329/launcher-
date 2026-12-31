/* Worlds of a server: looked at, copied in, handed out and put aside. A world of the single player game is only ever read:
   the server gets a copy. */
import { copyFile, mkdir, readFile, readdir, rename, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { gunzip } from 'node:zlib'
import { LauncherError, cancelled } from './errors.js'
import { inside, save } from './files.js'
import { pack, walk } from './pack.js'
import { unzip } from './zip.js'

const NAME = /^[^\\/:*?"<>|\p{Cc}]{1,64}$/u
/* The name of a folder. Points at its ends and the names Windows keeps for itself are refused */
export const worldName = value => { const name = String(value ?? '').trim(); if (!NAME.test(name) || /^\.|\.$/.test(name) || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) throw new LauncherError('WORLD_NAME'); return name }

/* ---- level.dat: the tree of names and values the game keeps about a world ---- */
const open = promisify(gunzip)
export const nbt = data => {
    let at = 0
    const step = n => { const from = at; at += n; if (at > data.length) throw new LauncherError('WORLD_NONE'); return from }
    const text = () => { const n = data.readUInt16BE(step(2)); return data.toString('utf8', step(n), at) }
    const many = run => { const n = data.readInt32BE(step(4)); if (n < 0 || n > data.length) throw new LauncherError('WORLD_NONE'); return Array.from({ length: n }, run) }
    const read = (kind, deep = 0) => {
        if (deep > 64) throw new LauncherError('WORLD_NONE')
        switch (kind) {
            case 1: return data.readInt8(step(1))
            case 2: return data.readInt16BE(step(2))
            case 3: return data.readInt32BE(step(4))
            case 4: return data.readBigInt64BE(step(8))
            case 5: return data.readFloatBE(step(4))
            case 6: return data.readDoubleBE(step(8))
            case 7: return many(() => data.readInt8(step(1)))
            case 8: return text()
            case 9: { const sort = data.readUInt8(step(1)); return many(() => read(sort, deep + 1)) }
            case 10: { const out = {}; for (;;) { const sort = data.readUInt8(step(1)); if (!sort) return out; const name = text(); out[name] = read(sort, deep + 1) } }
            case 11: return many(() => data.readInt32BE(step(4)))
            case 12: return many(() => data.readBigInt64BE(step(8)))
            default: throw new LauncherError('WORLD_NONE')
        }
    }
    const kind = data.readUInt8(step(1)); text()
    return read(kind)
}
/* What is worth showing. A file that cannot be read says nothing and is no error */
export const about = async folder => {
    try {
        const { Data: x } = nbt(await open(await readFile(join(folder, 'level.dat')), { maxOutputLength: 64e6 }))
        const seed = x.WorldGenSettings?.seed ?? x.RandomSeed
        return { title: String(x.LevelName ?? '').slice(0, 80), version: x.Version?.Name ? String(x.Version.Name).slice(0, 40) : null, seed: seed === undefined ? null : String(seed), played: Number(x.LastPlayed) || null, hardcore: !!(x.hardcore ?? x.difficulty_settings?.hardcore), mode: ['survival', 'creative', 'adventure', 'spectator'][x.GameType] ?? null }
    } catch { return null }
}

const has = (folder, name) => stat(join(folder, name)).then(x => x.isFile(), () => false)
/* Paper keeps the Nether and the End in folders of their own next to the world */
const PARTS = ['_nether', '_the_end']
const partsOf = async (root, name) => { const out = [name]; for (const x of PARTS) if (await stat(join(root, name + x)).then(y => y.isDirectory(), () => false)) out.push(name + x); return out }
const HELD = way => /(^|\/)session\.lock$/.test(way)
/* The game locks this file as long as a world is open, and Windows then lets nobody read it */
export const free = async world => { try { await readFile(join(world, 'session.lock')) } catch (error) { if (['EBUSY', 'EACCES', 'EPERM'].includes(error.code)) throw new LauncherError('WORLD_OPEN') } }

export const list = async (root, now) => {
    const names = (await readdir(root, { withFileTypes: true }).catch(() => [])).filter(x => x.isDirectory()).map(x => x.name), out = []
    for (const name of names) {
        if (!await has(join(root, name), 'level.dat')) continue
        const base = PARTS.map(x => name.endsWith(x) && name.slice(0, -x.length)).find(Boolean)
        if (base && names.includes(base)) continue
        const files = (await Promise.all((await partsOf(root, name)).map(x => walk(join(root, x))))).flat()
        out.push({ name, on: name === now, size: files.reduce((sum, x) => sum + x.size, 0), changed: files.reduce((last, x) => Math.max(last, x.time), 0) || null, ...await about(join(root, name)) })
    }
    // The one that is made at the next start has no folder yet
    if (now && !out.some(x => x.on)) out.unshift({ name: now, on: true, size: 0, changed: null, coming: true })
    return out.sort((a, b) => b.on - a.on || a.name.localeCompare(b.name))
}

export const copy = async (from, to, { signal, progress = () => {}, skip = () => false } = {}) => {
    const files = await walk(from, x => HELD(x) || skip(x)), total = files.reduce((sum, x) => sum + x.size, 0)
    let done = 0
    for (const one of files) {
        if (signal?.aborted) throw cancelled()
        const at = inside(to, one.way)
        await mkdir(dirname(at), { recursive: true }); await copyFile(one.path, at)
        done += one.size; progress({ done, total, speed: 0 })
    }
    return files.length
}
const taken = (root, name) => stat(join(root, name)).then(() => true, () => false)
/* A name nobody uses yet: "world", "world 2" */
export const spare = async (root, wish) => { for (let i = 1; ; i++) { const name = i === 1 ? wish : `${wish.slice(0, 58)} ${i}`; if (!await taken(root, name)) return name } }

/* From a folder: a world itself, or a folder with exactly one world in it */
export const bring = async (from, root, wish, more) => {
    let home = from
    if (!await has(home, 'level.dat')) {
        const inner = []
        for (const x of await readdir(from, { withFileTypes: true }).catch(() => [])) if (x.isDirectory() && await has(join(from, x.name), 'level.dat') && !PARTS.some(y => x.name.endsWith(y))) inner.push(x.name)
        if (inner.length !== 1) throw new LauncherError('WORLD_NONE')
        home = join(from, inner[0])
    }
    await free(home)
    const name = await spare(root, wish), to = inside(root, name)
    try { await copy(home, to, more) } catch (error) { await rm(to, { recursive: true, force: true }); throw error }
    return name
}
/* From a zip file. The world may lie in any folder inside of it */
export const unpack = async (path, root, wish, { signal } = {}) => {
    const homes = []
    await unzip(path, name => { if (/(^|\/)level\.dat$/.test(name)) homes.push(name.slice(0, -'level.dat'.length)); return false }, () => {})
    const home = homes.sort((a, b) => a.split('/').length - b.split('/').length || a.length - b.length)[0]
    if (home === undefined) throw new LauncherError('WORLD_NONE')
    const name = await spare(root, wish), to = inside(root, name)
    try { await unzip(path, x => x.startsWith(home) && !HELD(x), async (x, data) => { if (signal?.aborted) throw cancelled(); const at = inside(to, x.slice(home.length)); await mkdir(dirname(at), { recursive: true }); await save(at, data) }, { most: 2e9 }) }
    catch (error) { await rm(to, { recursive: true, force: true }); throw error }
    return name
}
export const hand = async (root, name, path, more) => {
    const files = []
    for (const part of await partsOf(root, name)) for (const x of await walk(inside(root, part), HELD)) files.push({ ...x, way: `${part}/${x.way}` })
    if (!files.length) throw new LauncherError('WORLD_NONE')
    return pack(path, files, more)
}
export const move = async (root, name, to) => {
    if (await taken(root, to)) throw new LauncherError('WORLD_TAKEN')
    for (const part of await partsOf(root, name)) await rename(inside(root, part), inside(root, to + part.slice(name.length)))
}
export const twice = async (root, name, more) => {
    const to = await spare(root, `${name.slice(0, 58)} copy`)
    for (const part of await partsOf(root, name)) await copy(inside(root, part), inside(root, to + part.slice(name.length)), more)
    return to
}
/* Into the recycle bin, so that a wrong click can be taken back */
export const away = async (root, name, trash) => { for (const part of (await partsOf(root, name)).reverse()) if (await taken(root, part)) await trash(inside(root, part)) }
/* Only the Nether or the End: the server makes a fresh one at its next start */
export const fresh = async (root, name, which, trash) => {
    const [part, old, now] = { nether: ['_nether', 'DIM-1', 'the_nether'], end: ['_the_end', 'DIM1', 'the_end'] }[which] ?? []
    if (!part) throw new LauncherError('BAD_INPUT', 'dimension')
    let found = 0
    for (const way of [[name + part], [name, old], [name, 'dimensions', 'minecraft', now]]) if (await taken(root, join(...way))) { await trash(inside(root, ...way)); found++ }
    return found > 0
}

/* Every world of the single player game on this computer: the ones of the instances and of the official launcher */
export const saves = async places => {
    const out = []
    for (const { from, folder } of places) for (const one of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
        if (!one.isDirectory() || !await has(join(folder, one.name), 'level.dat')) continue
        const path = join(folder, one.name), info = await about(path)
        out.push({ path, from, name: info?.title || one.name, version: info?.version ?? null, played: info?.played ?? null, hardcore: !!info?.hardcore, mode: info?.mode ?? null })
    }
    return out.sort((a, b) => (b.played ?? 0) - (a.played ?? 0))
}
