/* Mods from Modrinth, for instances with Fabric. The list of what was added stands in mods.json next to the game folder. */
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { LauncherError } from './errors.js'
import { inside, load, save } from './files.js'
import { ask } from './net.js'
import { download, missing } from './download.js'

const API = 'https://api.modrinth.com/v2'
const FILES = 'https://cdn.modrinth.com/'
const FILE = /^[^\\/:*?"<>|\p{Cc}]{1,200}\.jar$/u
const OFF = '.disabled'
const some = value => encodeURIComponent(JSON.stringify(value))
const picture = url => typeof url === 'string' && url.startsWith(FILES) ? url : null

export class Mods {
    constructor(address = API, files = FILES) { this.api = address; this.cdn = files }
    async find({ version, words = '', from = 0 }, signal) {
        const facets = [['project_type:mod'], ['categories:fabric'], [`versions:${version}`]]
        const answer = await ask(`${this.api}/search?query=${encodeURIComponent(String(words).slice(0, 100))}&limit=20&offset=${Number(from) || 0}&index=${words ? 'relevance' : 'downloads'}&facets=${some(facets)}`, { signal })
        return { total: answer.total_hits, mods: answer.hits.map(x => ({ id: x.project_id, title: x.title, author: x.author, text: x.description, downloads: x.downloads, icon: picture(x.icon_url) })) }
    }
    async list(folder) {
        const known = await load(join(folder, 'mods.json'), {})
        const names = await readdir(join(folder, 'minecraft', 'mods')).catch(() => [])
        const out = []
        for (const name of names) {
            const on = !name.endsWith(OFF)
            const file = on ? name : name.slice(0, -OFF.length)
            if (!FILE.test(file)) continue
            const { size } = await stat(join(folder, 'minecraft', 'mods', name))
            out.push({ ...known[file], file, on, size })
        }
        return out.sort((a, b) => (a.title ?? a.file).localeCompare(b.title ?? b.file))
    }
    /* The newest finished file for this version, or a test version when there is nothing else */
    async best(project, version, signal) {
        const list = await ask(`${this.api}/project/${encodeURIComponent(project)}/version?loaders=${some(['fabric'])}&game_versions=${some([version])}`, { signal }).catch(error => { if (error.code === 'NOT_FOUND') return []; throw error })
        return list.find(x => x.version_type === 'release') ?? list.find(x => x.version_type === 'beta') ?? list[0]
    }
    /* The mod and everything it requires, without what is there already */
    async plan(project, version, has, signal) {
        const todo = [{ project }], done = new Map()
        while (todo.length) {
            const next = todo.shift()
            let one
            if (next.release) one = await ask(`${this.api}/version/${encodeURIComponent(next.release)}`, { signal })
            if (!one || !one.loaders?.includes('fabric') || !one.game_versions?.includes(version)) one = await this.best(next.project ?? one?.project_id, version, signal)
            if (!one) throw new LauncherError('MOD_NONE', { version })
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
        const releases = await this.plan(project, version, new Set(there.map(x => x.project).filter(Boolean)), signal)
        const projects = await ask(`${this.api}/projects?ids=${some(releases.map(x => x.project_id))}`, { signal })
        const mods = join(folder, 'minecraft', 'mods')
        const items = releases.map(x => {
            const file = x.files.find(f => f.primary) ?? x.files[0]
            if (!file || !FILE.test(file.filename) || !file.url.startsWith(this.cdn) || !/^[0-9a-f]{128}$/.test(file.hashes?.sha512 ?? '')) throw new LauncherError('SERVER_DOWN', `Modrinth sent no usable file for ${x.name}`)
            const about = projects.find(p => p.id === x.project_id)
            return { url: file.url, sha512: file.hashes.sha512, size: file.size, path: inside(mods, file.filename), file: file.filename, about: { project: x.project_id, title: about?.title ?? x.name, version: x.version_number, text: about?.description ?? '', icon: picture(about?.icon_url) } }
        })
        await mkdir(mods, { recursive: true })
        await download(await missing(items, { signal, deep: true }), { root: folder, signal, progress })
        const known = await load(join(folder, 'mods.json'), {})
        for (const { file, about } of items) {
            // an older file of the same mod must not stay next to the new one
            for (const old of there) if (old.project === about.project && old.file !== file) { await this.remove(folder, old.file); delete known[old.file] }
            await rm(inside(mods, file + OFF), { force: true })
            known[file] = about
        }
        await save(join(folder, 'mods.json'), known)
        return items.map(x => x.about.title)
    }
    async turn(folder, file, on) {
        if (!FILE.test(file ?? '')) throw new LauncherError('BAD_INPUT', 'file')
        const at = inside(folder, 'minecraft', 'mods', file)
        await rename(on ? at + OFF : at, on ? at : at + OFF)
        return true
    }
    async remove(folder, file) {
        if (!FILE.test(file ?? '')) throw new LauncherError('BAD_INPUT', 'file')
        const at = inside(folder, 'minecraft', 'mods', file)
        await rm(at, { force: true }); await rm(at + OFF, { force: true })
        const known = await load(join(folder, 'mods.json'), {})
        if (known[file]) { delete known[file]; await save(join(folder, 'mods.json'), known) }
        return true
    }
}
