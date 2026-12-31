/* Two more places for plugins, next to Modrinth: Hangar of the makers of Paper, and SpigotMC through Spiget. Both hand a file
   to the shelf of the server, so the list, on and off, and removing work the same for all. */
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { LauncherError } from './errors.js'
import { inside, swap } from './files.js'
import { download } from './download.js'
import { read } from './mods.js'
import { ask } from './net.js'

const HANGAR = 'https://hangar.papermc.io/api/v1', SPIGET = 'https://api.spiget.org/v2', SPIGET_FILES = 'https://cdn.spiget.org/file/spiget-resources/'
const cut = (x, most) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, most)
const jar = (name, instead) => { const x = cut(name, 180).replace(/[\\/:*?"<>|\p{Cc}]/gu, '-'); return /\.jar$/i.test(x) ? x : `${instead.replace(/[^\w.+-]+/g, '-').slice(0, 80)}.jar` }

/* The files of Hangar lie on its own server; one that only links to another website is not fetched */
export class Hangar {
    constructor({ api = HANGAR, files = 'https://hangarcdn.papermc.io/' } = {}, platform = 'PAPER') { Object.assign(this, { api, files, platform }) }
    async find({ version, words = '', from = 0 }, signal) {
        const answer = await ask(`${this.api}/projects?limit=20&offset=${Number(from) || 0}&platform=${this.platform}${version ? `&version=${encodeURIComponent(version)}` : ''}${words ? `&q=${encodeURIComponent(String(words).slice(0, 100))}` : ''}&sort=-downloads`, { signal })
        return { total: answer.pagination?.count ?? 0, mods: (answer.result ?? []).map(x => ({ id: cut(x.namespace?.slug, 64), title: cut(x.name, 80), author: cut(x.namespace?.owner, 60), text: cut(x.description, 300), downloads: Number(x.stats?.downloads) || 0, icon: String(x.avatarUrl ?? '').startsWith(this.files) ? x.avatarUrl : null })).filter(x => /^[\w.-]+$/.test(x.id)) }
    }
    /* The newest finished file, or a test version when there is nothing else */
    async best(slug, version, signal) {
        const answer = await ask(`${this.api}/projects/${encodeURIComponent(slug)}/versions?limit=25&offset=0&platform=${this.platform}${version ? `&platformVersion=${encodeURIComponent(version)}` : ''}`, { signal }).catch(error => { if (error.code === 'NOT_FOUND') return {}; throw error }), all = answer.result ?? []
        return all.find(x => /^release$/i.test(x.channel?.name ?? '')) ?? all[0]
    }
    async add(shelf, folder, slug, version, { signal, progress }, deep = 0, done = new Set()) {
        if (!/^[\w.-]{1,64}$/.test(slug ?? '')) throw new LauncherError('BAD_INPUT', 'plugin')
        done.add(slug.toLowerCase())
        const one = await this.best(slug, version, signal), file = one?.downloads?.[this.platform]
        if (!one || !file) throw new LauncherError('MOD_NONE', { version: version ?? '', type: 'plugin' })
        if (!file.downloadUrl?.startsWith(this.files) || !/^[0-9a-f]{64}$/.test(file.fileInfo?.sha256Hash ?? '')) throw new LauncherError('PLUGIN_ELSEWHERE', cut(file.externalUrl, 200))
        const about = await ask(`${this.api}/projects/${encodeURIComponent(slug)}`, { signal }), title = cut(about.name, 80), titles = [title]
        const there = new Set((await shelf.list(folder)).flatMap(x => [x.hangar, (x.title ?? '').toLowerCase()]))
        // What it cannot work without comes along, as long as it is on Hangar too
        for (const need of deep < 3 ? one.pluginDependencies?.[this.platform] ?? [] : []) if (need.required && need.name && !need.externalUrl && !done.has(need.name.toLowerCase()) && !there.has(need.name) && !there.has(need.name.toLowerCase())) titles.push(...await this.add(shelf, folder, need.name, version, { signal, progress }, deep + 1, done))
        const name = jar(file.fileInfo.name, `${slug}-${one.name}`)
        await shelf.put(folder, { url: file.downloadUrl, sha256: file.fileInfo.sha256Hash, size: file.fileInfo.sizeBytes, file: name, same: x => x.hangar === slug, about: { hangar: slug, from: 'Hangar', title, version: cut(one.name, 40), text: cut(about.description, 300), icon: String(about.avatarUrl ?? '').startsWith(this.files) ? about.avatarUrl : null } }, { signal, progress })
        return titles
    }
}

/* SpigotMC names no checksum. So the file is opened first, and only a real plugin goes into the folder */
export class Spigot {
    constructor({ api = SPIGET, files = SPIGET_FILES } = {}) { Object.assign(this, { api, files }) }
    async find({ words = '', from = 0 }, signal) {
        const page = Math.floor((Number(from) || 0) / 20) + 1, fields = 'fields=id,name,tag,icon,downloads,testedVersions,external,premium,file', text = String(words).trim().slice(0, 100)
        const list = await ask(text ? `${this.api}/search/resources/${encodeURIComponent(text)}?field=name&size=20&page=${page}&sort=-downloads&${fields}` : `${this.api}/resources/free?size=20&page=${page}&sort=-downloads&${fields}`, { signal }).catch(error => { if (error.code === 'NOT_FOUND') return []; throw error })
        const some = (Array.isArray(list) ? list : []).filter(x => Number.isInteger(x.id) && !x.premium && !x.external && x.file?.type === '.jar')
        // How many there are in all it does not say. A full page means there may be more
        return { total: (page - 1) * 20 + (list.length === 20 ? some.length + 1 : some.length), next: list.length === 20 ? page * 20 : null, mods: some.map(x => ({ id: String(x.id), title: cut(x.name, 80), author: 'SpigotMC', text: `${cut(x.tag, 220)}${x.testedVersions?.length ? `  ·  tested with ${x.testedVersions.slice(-3).join(', ')}` : ''}`, downloads: Number(x.downloads) || 0, icon: /^[A-Za-z0-9+/=]{20,400000}$/.test(x.icon?.data ?? '') ? `data:image/jpeg;base64,${x.icon.data}` : null })) }
    }
    async add(shelf, folder, id, version, { signal, progress }) {
        if (!/^\d{1,9}$/.test(id ?? '')) throw new LauncherError('BAD_INPUT', 'plugin')
        const x = await ask(`${this.api}/resources/${id}?fields=id,name,tag,external,premium,file,version`, { signal })
        if (x.premium || x.external || x.file?.type !== '.jar') throw new LauncherError('PLUGIN_ELSEWHERE', `https://www.spigotmc.org/resources/${id}/`)
        const release = await ask(`${this.api}/resources/${id}/versions/latest?fields=name`, { signal }).catch(() => null), draft = join(folder, `draft-${randomBytes(4).toString('hex')}.jar`), place = join(folder, ...shelf.place)
        try {
            await download([{ url: `${this.files}${id}.jar`, path: draft }], { root: folder, signal, progress })
            const says = await read(draft)
            if (says.side !== 'server') throw new LauncherError('MOD_FILE')
            const title = cut(says.title ?? x.name, 80), file = jar('', `${title}-${cut(release?.name ?? says.version ?? id, 30)}`)
            await mkdir(place, { recursive: true })
            await shelf.take(folder, file, y => y.spigot === Number(id), { spigot: Number(id), from: 'SpigotMC', title, version: cut(says.version ?? release?.name, 40), text: cut(says.text ?? x.tag, 300), icon: null }, () => swap(draft, inside(place, file)))
            return [title]
        } finally { await rm(draft, { force: true }) }
    }
}
