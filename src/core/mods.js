/* Mods from Modrinth, for instances with Fabric, and the mods or plugins of a server. The list of what was added stands in
   mods.json next to the game folder. */
import { copyFile, mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { LauncherError } from './errors.js'
import { hash, inside, load, save } from './files.js'
import { ask } from './net.js'
import { download, missing } from './download.js'
import { unzip } from './zip.js'

const API = 'https://api.modrinth.com/v2'
const FILES = 'https://cdn.modrinth.com/'
const FILE = /^[^\\/:*?"<>|\p{Cc}]{1,200}\.jar$/u
const ZIP = /^[^\\/:*?"<>|\p{Cc}]{1,200}\.zip$/u
const OFF = '.disabled'
const some = value => encodeURIComponent(JSON.stringify(value))
const picture = url => typeof url === 'string' && url.startsWith(FILES) ? url : null

/* What a file says about itself: { title, version, text, side }. `side` is 'client', 'server' or 'both', or null when it says nothing */
export const read = async path => {
    let found = null, plugin = false, any = false
    const cut = (x, most) => typeof x === 'string' && x.trim() ? x.trim().slice(0, most) : undefined
    try {
        await unzip(path, name => { any = true; return ['fabric.mod.json', 'quilt.mod.json', 'plugin.yml', 'paper-plugin.yml', 'velocity-plugin.json'].includes(name) }, (name, data) => {
            const text = data.toString('utf8')
            if (name === 'fabric.mod.json') { const x = JSON.parse(text.replace(/[\n\r\t]/g, ' ')); found = { id: cut(x.id, 64), title: cut(x.name ?? x.id, 80), version: cut(x.version, 40), text: cut(x.description, 300), side: { client: 'client', server: 'server' }[x.environment] ?? 'both' } }
            else if (name.endsWith('.yml')) { plugin = true; const line = key => cut(new RegExp(`^${key}:[ \\t]*['"]?([^'"\\r\\n]{1,300})`, 'm').exec(text)?.[1], 300); found ??= { title: line('name'), version: line('version'), text: line('description'), side: 'server' } }
        })
    } catch (error) { if (!any || !(error instanceof SyntaxError)) throw new LauncherError('MOD_FILE', String(error.message ?? '').slice(0, 200)) }
    return { side: plugin ? 'server' : null, ...found }
}

/* A data pack has pack.mcmeta right at its top */
const aboutPack = async path => {
    let about = null
    await unzip(path, name => name === 'pack.mcmeta', (name, data) => { about = { side: 'server' }; try { const says = JSON.parse(data.toString('utf8').replace(/^\uFEFF/, '')).pack?.description; if (typeof says === 'string') about.text = says.replace(/§./g, '').slice(0, 300) } catch { /* it still is one */ } }).catch(() => {})
    if (!about) throw new LauncherError('PACK_FILE')
    return { ...about, title: basename(path).replace(/\.zip$/i, '') }
}

export class Mods {
    /* `place` is the folder for the files, `server` leaves out what is only for players */
    constructor(address = API, files = FILES, { loaders = ['fabric'], place = ['minecraft', 'mods'], type = 'mod', server = false, book = 'mods.json', ext = 'jar' } = {}) { this.api = address; this.cdn = files; Object.assign(this, { loaders, place, type, server, book, file: ext === 'zip' ? ZIP : FILE }) }
    async find({ version, words = '', from = 0 }, signal) {
        const facets = [[`project_type:${this.type}`], this.loaders.map(x => `categories:${x}`), [`versions:${version}`], ...this.server && this.type === 'mod' ? [['server_side:required', 'server_side:optional']] : []]
        const answer = await ask(`${this.api}/search?query=${encodeURIComponent(String(words).slice(0, 100))}&limit=20&offset=${Number(from) || 0}&index=${words ? 'relevance' : 'downloads'}&facets=${some(facets)}`, { signal })
        return { total: answer.total_hits, mods: answer.hits.map(x => ({ id: x.project_id, title: x.title, author: x.author, text: x.description, downloads: x.downloads, icon: picture(x.icon_url) })) }
    }
    async list(folder) {
        const known = await load(join(folder, this.book), {})
        const names = await readdir(join(folder, ...this.place)).catch(() => [])
        const out = []
        for (const name of names) {
            const on = !name.endsWith(OFF)
            const file = on ? name : name.slice(0, -OFF.length)
            if (!this.file.test(file)) continue
            const { size } = await stat(join(folder, ...this.place, name))
            out.push({ ...known[file], file, on, size })
        }
        return out.sort((a, b) => (a.title ?? a.file).localeCompare(b.title ?? b.file))
    }
    /* The newest finished file for this version, or a test version when there is nothing else */
    async best(project, version, signal) {
        const list = await ask(`${this.api}/project/${encodeURIComponent(project)}/version?loaders=${some(this.loaders)}&game_versions=${some([version])}`, { signal }).catch(error => { if (error.code === 'NOT_FOUND') return []; throw error })
        return list.find(x => x.version_type === 'release') ?? list.find(x => x.version_type === 'beta') ?? list[0]
    }
    /* The mod and everything it requires, without what is there already */
    async plan(project, version, has, signal) {
        const todo = [{ project }], done = new Map()
        while (todo.length) {
            const next = todo.shift()
            let one
            if (next.release) one = await ask(`${this.api}/version/${encodeURIComponent(next.release)}`, { signal })
            if (!one || !one.loaders?.some(x => this.loaders.includes(x)) || !one.game_versions?.includes(version)) one = await this.best(next.project ?? one?.project_id, version, signal)
            if (!one) throw new LauncherError('MOD_NONE', { version, type: this.type, loader: this.loaders[0] })
            if (done.has(one.project_id) || (done.size && has.has(one.project_id))) continue
            if (done.size >= 60) throw new LauncherError('SERVER_DOWN', 'Too many files belong to this mod')
            done.set(one.project_id, one)
            for (const x of one.dependencies ?? []) if (x.dependency_type === 'required' && (x.project_id || x.version_id) && !done.has(x.project_id) && !has.has(x.project_id)) todo.push({ project: x.project_id, release: x.version_id })
        }
        return [...done.values()]
    }
    async add(folder, project, version, { signal, progress }) {
        if (!/^[\w-]{1,64}$/.test(project ?? '')) throw new LauncherError('BAD_INPUT', 'mod')
        const there = await this.list(folder)
        let releases = await this.plan(project, version, new Set(there.map(x => x.project).filter(Boolean)), signal)
        const projects = await ask(`${this.api}/projects?ids=${some(releases.map(x => x.project_id))}`, { signal })
        if (this.server && this.type === 'mod') {
            const only = x => projects.find(p => p.id === x.project_id)?.server_side === 'unsupported'
            if (only(releases[0])) throw new LauncherError('MOD_SIDE')
            releases = releases.filter(x => !only(x))
        }
        const mods = join(folder, ...this.place)
        const items = releases.map(x => {
            const file = x.files.find(f => f.primary) ?? x.files[0]
            if (!file || !this.file.test(file.filename) || !file.url.startsWith(this.cdn) || !/^[0-9a-f]{128}$/.test(file.hashes?.sha512 ?? '')) throw new LauncherError('SERVER_DOWN', `Modrinth sent no usable file for ${x.name}`)
            const about = projects.find(p => p.id === x.project_id)
            return { url: file.url, sha512: file.hashes.sha512, size: file.size, path: inside(mods, file.filename), file: file.filename, about: { project: x.project_id, ...about?.slug && { slug: String(about.slug).slice(0, 64) }, title: about?.title ?? x.name, version: x.version_number, text: about?.description ?? '', icon: picture(about?.icon_url), ...about?.client_side && { client: about.client_side, server: about.server_side } } }
        })
        await mkdir(mods, { recursive: true })
        await download(await missing(items, { signal, deep: true }), { root: folder, signal, progress })
        const known = await load(join(folder, this.book), {})
        for (const { file, about } of items) {
            // an older file of the same mod must not stay next to the new one
            for (const old of there) if (old.project === about.project && old.file !== file) { await this.remove(folder, old.file); delete known[old.file] }
            await rm(inside(mods, file + OFF), { force: true })
            known[file] = about
        }
        await save(join(folder, this.book), known)
        return items.map(x => x.about.title)
    }
    /* A file from another place than Modrinth. `run` puts it into the folder, `same` knows older files of the same project */
    async take(folder, file, same, about, run) {
        if (!this.file.test(file)) throw new LauncherError('SERVER_DOWN', 'No usable name for the file')
        const there = await this.list(folder)
        await mkdir(join(folder, ...this.place), { recursive: true })
        await run()
        for (const old of there) if (same(old) && old.file !== file) await this.remove(folder, old.file)
        await rm(inside(folder, ...this.place, file + OFF), { force: true })
        await save(join(folder, this.book), { ...await load(join(folder, this.book), {}), [file]: about })
    }
    put(folder, { file, same, about, ...item }, { signal, progress }) { return this.take(folder, file, same, about, async () => { const path = inside(folder, ...this.place, file); await download(await missing([{ ...item, path }], { signal, deep: true }), { root: folder, signal, progress }) }) }
    /* Which files have a newer one for this version. Modrinth knows them by their checksum */
    async news(folder, version, signal) {
        const some = (await this.list(folder)).filter(x => x.project), sums = new Map(await Promise.all(some.map(async x => [await hash(join(folder, ...this.place, x.on ? x.file : x.file + OFF), 'sha512'), x])))
        if (!sums.size) return []
        const answer = await ask(`${this.api}/version_files/update`, { signal, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hashes: [...sums.keys()], algorithm: 'sha512', loaders: this.loaders, game_versions: [version] }) })
        return [...sums].flatMap(([sum, x]) => { const next = answer?.[sum]; return next && !next.files?.some(y => y.hashes?.sha512 === sum) ? [{ file: x.file, project: x.project, title: x.title ?? x.file, now: x.version ?? null, next: String(next.version_number).slice(0, 40) }] : [] })
    }
    /* Several at once, for the ready-made sets. What has no file for this version is named and left out */
    async addAll(folder, projects, version, more) {
        if (!Array.isArray(projects) || !projects.length || projects.length > 20) throw new LauncherError('BAD_INPUT', 'mods')
        const added = [], left = []
        for (const one of projects) try { added.push(...await this.add(folder, one, version, more)) } catch (error) { if (error.code !== 'MOD_NONE' && error.code !== 'MOD_SIDE') throw error; left.push(one) }
        if (!added.length) throw new LauncherError('MOD_NONE', { version, type: this.type, loader: this.loaders[0] })
        return { added: [...new Set(added)], left }
    }
    /* A file the player has already. It is copied, and what it says about itself is kept */
    async bring(folder, path) {
        const file = basename(path)
        if (!this.file.test(file)) throw new LauncherError(this.file === ZIP ? 'PACK_FILE' : 'MOD_FILE')
        const found = this.file === ZIP ? await aboutPack(path) : await read(path)
        if (this.server && found.side === 'client') throw new LauncherError('MOD_SIDE')
        await mkdir(join(folder, ...this.place), { recursive: true })
        await copyFile(path, inside(folder, ...this.place, file)); await rm(inside(folder, ...this.place, file + OFF), { force: true })
        const known = await load(join(folder, this.book), {})
        known[file] = { title: found.title ?? file, version: found.version, text: found.text ?? 'Added from a file' }
        await save(join(folder, this.book), known)
        return known[file].title
    }
    async turn(folder, file, on) {
        if (!this.file.test(file ?? '')) throw new LauncherError('BAD_INPUT', 'file')
        const at = inside(folder, ...this.place, file)
        await rename(on ? at + OFF : at, on ? at : at + OFF)
        return true
    }
    async remove(folder, file) {
        if (!this.file.test(file ?? '')) throw new LauncherError('BAD_INPUT', 'file')
        const at = inside(folder, ...this.place, file)
        await rm(at, { force: true }); await rm(at + OFF, { force: true })
        const known = await load(join(folder, this.book), {})
        if (known[file]) { delete known[file]; await save(join(folder, this.book), known) }
        return true
    }
}
