/* Modpacks from Modrinth. A pack is a zip file with a list (modrinth.index.json) of what to download, and a folder with
   settings that go over it. Every pack becomes an instance of its own. */
import { mkdir, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { LauncherError } from './errors.js'
import { hash, inside, save } from './files.js'
import { ask } from './net.js'
import { download } from './download.js'
import { pack } from './pack.js'
import { unzip } from './zip.js'

const API = 'https://api.modrinth.com/v2'
const FILES = 'https://cdn.modrinth.com/'
/* The places a pack may name, by the rules of Modrinth */
const ALLOWED = ['cdn.modrinth.com', 'github.com', 'raw.githubusercontent.com', 'gitlab.com']
const some = value => encodeURIComponent(JSON.stringify(value))
const picture = url => typeof url === 'string' && url.startsWith(FILES) ? url : null
const LIST = 'modrinth.index.json'

export class Packs {
    constructor(address = API, files = FILES) { this.api = address; this.cdn = files }
    async find({ words = '', from = 0 }, signal) {
        const answer = await ask(`${this.api}/search?query=${encodeURIComponent(String(words).slice(0, 100))}&limit=20&offset=${Number(from) || 0}&index=${words ? 'relevance' : 'downloads'}&facets=${some([['project_type:modpack'], ['categories:fabric']])}`, { signal })
        return { total: answer.total_hits, packs: answer.hits.map(x => ({ id: x.project_id, title: x.title, author: x.author, text: x.description, downloads: x.downloads, icon: picture(x.icon_url), versions: (x.versions ?? []).filter(v => /^\d+(\.\d+)+$/.test(v)).slice(-1)[0] ?? null })) }
    }
    /* The newest finished file that runs with Fabric */
    async best(project, signal) {
        if (!/^[\w-]{1,64}$/.test(project ?? '')) throw new LauncherError('BAD_INPUT', 'modpack')
        const list = await ask(`${this.api}/project/${encodeURIComponent(project)}/version?loaders=${some(['fabric'])}`, { signal }).catch(error => { if (error.code === 'NOT_FOUND') return []; throw error })
        const one = list.find(x => x.version_type === 'release') ?? list.find(x => x.version_type === 'beta') ?? list[0]
        const file = one?.files.find(x => x.primary && x.filename.endsWith('.mrpack')) ?? one?.files.find(x => x.filename.endsWith('.mrpack'))
        if (!file) throw new LauncherError('PACK_NONE')
        if (!file.url.startsWith(this.cdn) || !/^[0-9a-f]{128}$/.test(file.hashes?.sha512 ?? '')) throw new LauncherError('PACK_BROKEN', 'Modrinth sent no usable file')
        return { url: file.url, sha512: file.hashes.sha512, size: file.size }
    }
    safe(url) { try { return url.startsWith(this.cdn) || (new URL(url).protocol === 'https:' && ALLOWED.includes(new URL(url).hostname)) } catch { return false } }
    async read(path) {
        let list = null
        await unzip(path, name => name === LIST, (name, data) => { list = JSON.parse(data.toString('utf8')) }).catch(error => { throw error instanceof SyntaxError ? new LauncherError('PACK_BROKEN', 'Its list is unreadable') : error })
        if (list?.formatVersion !== 1 || list.game !== 'minecraft' || !Array.isArray(list.files) || !list.dependencies?.minecraft) throw new LauncherError('PACK_BROKEN', 'Its list is not complete')
        if (!list.dependencies['fabric-loader']) throw new LauncherError('PACK_NONE')
        return list
    }
    /* What of the list belongs onto the computer of a player, or onto a server, each with a safe place inside the game folder */
    plan(list, game, side = 'client') {
        return list.files.filter(x => x.env?.[side] !== 'unsupported').map(x => {
            const url = x.downloads?.find(y => this.safe(y))
            if (typeof x.path !== 'string' || !url || !/^[0-9a-f]{128}$/.test(x.hashes?.sha512 ?? '')) throw new LauncherError('PACK_BROKEN', `No safe file for ${String(x.path).slice(0, 100)}`)
            return { url, sha512: x.hashes.sha512, sha1: x.hashes.sha1, size: x.fileSize, path: inside(game, x.path), way: x.path }
        })
    }
    async fetch(project, { root, signal, step }) {
        const file = { ...await this.best(project, signal), path: inside(root, 'packs', `${project}.mrpack`) }
        await download([file], { root, signal, progress: step('pack') })
        return file.path
    }
    /* Everything of the pack into the game folder: the files of its list, its settings, and over them the ones for this side */
    async fill(path, list, { root, folder, game, side, signal, step }) {
        const files = this.plan(list, game, side)
        await download(files, { root, signal, progress: step('mods') })
        for (const top of ['overrides/', `${side}-overrides/`]) await unzip(path, name => name.startsWith(top), async (name, data) => { const at = inside(game, name.slice(top.length)); await mkdir(dirname(at), { recursive: true }); await save(at, data) })
        await save(join(folder, 'mods.json'), await this.names(files, signal).catch(error => { if (error.code === 'CANCELLED') throw error; return {} }))
    }
    /* `make({ name, version, loader })` creates the instance and answers with { id, folder }. `own` is a file the player has already */
    async add(project, { root, make, signal, step, own }) {
        const path = own ?? await this.fetch(project, { root, signal, step })
        try {
            const list = await this.read(path)
            const one = await make({ name: String(list.name || 'Modpack').slice(0, 40), version: list.dependencies.minecraft, loader: { kind: 'fabric', version: list.dependencies['fabric-loader'] } })
            await this.fill(path, list, { root, folder: one.folder, game: join(one.folder, 'minecraft'), side: 'client', signal, step })
            return one.id
        } finally { if (!own) await rm(path, { force: true }) }
    }
    /* The same pack for a server */
    async serve(project, { root, folder, game, signal, step }) {
        const path = await this.fetch(project, { root, signal, step })
        try { const list = await this.read(path); await this.fill(path, list, { root, folder, game, side: 'server', signal, step }); return { version: list.dependencies.minecraft } }
        finally { await rm(path, { force: true }) }
    }
    async known(files, signal) {
        const sums = new Map(await Promise.all(files.map(async x => [x, await hash(x, 'sha512')])))
        return { sums, found: files.length ? await ask(`${this.api}/version_files`, { signal, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hashes: [...sums.values()], algorithm: 'sha512' }) }) : {} }
    }
    /* On which side a mod does something: path → { client, server }, each required, optional or unsupported */
    async sides(files, signal) {
        const { sums, found } = await this.known(files, signal), ids = [...new Set(Object.values(found).map(x => x.project_id))], projects = new Map(), out = new Map()
        for (let i = 0; i < ids.length; i += 100) for (const x of await ask(`${this.api}/projects?ids=${some(ids.slice(i, i + 100))}`, { signal })) projects.set(x.id, x)
        for (const [path, sum] of sums) { const x = projects.get(found[sum]?.project_id); if (x?.server_side) out.set(path, { client: x.client_side, server: x.server_side }) }
        return out
    }
    /* A pack out of mods that are here. What Modrinth knows is only named in it, everything else lies inside */
    async share({ name, version, loader, files, path, signal }) {
        const { sums, found } = await this.known(files, signal), list = [], inner = []
        for (const x of files) {
            const file = found[sums.get(x)]?.files.find(y => y.hashes.sha512 === sums.get(x))
            if (file && this.safe(file.url)) list.push({ path: `mods/${basename(x)}`, hashes: { sha1: file.hashes.sha1, sha512: file.hashes.sha512 }, env: { client: 'required', server: 'required' }, downloads: [file.url], fileSize: file.size })
            else inner.push({ way: `overrides/mods/${basename(x)}`, path: x })
        }
        await pack(path, [{ way: LIST, data: JSON.stringify({ formatVersion: 1, game: 'minecraft', versionId: '1', name, files: list, dependencies: { minecraft: version, 'fabric-loader': loader } }, null, 2) }, ...inner], { signal })
        return { mods: list.length + inner.length }
    }
    /* Titles and pictures for the list of mods. The game runs without them too */
    async names(files, signal) {
        const mods = files.filter(x => /^mods\/[^/]+\.jar$/.test(x.way))
        if (!mods.length) return {}
        const found = await ask(`${this.api}/version_files`, { signal, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hashes: mods.map(x => x.sha512), algorithm: 'sha512' }) })
        const ids = [...new Set(Object.values(found).map(x => x.project_id))], projects = new Map()
        for (let i = 0; i < ids.length; i += 100) for (const x of await ask(`${this.api}/projects?ids=${some(ids.slice(i, i + 100))}`, { signal })) projects.set(x.id, x)
        return Object.fromEntries(mods.flatMap(x => { const v = found[x.sha512], about = projects.get(v?.project_id); return v ? [[x.way.slice(5), { project: v.project_id, title: about?.title ?? v.name, version: v.version_number, text: about?.description ?? '', icon: picture(about?.icon_url), ...about?.server_side && { client: about.client_side, server: about.server_side } }]] : [] }))
    }
}
