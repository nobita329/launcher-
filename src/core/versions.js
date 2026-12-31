/* The list of versions and what belongs to one of them, as Mojang describes it in its own files. */
import { join } from 'node:path'
import { release } from 'node:os'
import { LauncherError } from './errors.js'
import { hash, hashOf, inside, load, save } from './files.js'
import { ask } from './net.js'

export const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'
export const FABRIC = 'https://meta.fabricmc.net/v2/versions/loader'
const ASSETS = 'https://resources.download.minecraft.net'

export const system = (platform = process.platform, arch = process.arch, version = release()) => ({
    os: platform === 'win32' ? 'windows' : platform === 'darwin' ? 'osx' : 'linux',
    arch: arch === 'ia32' ? 'x86' : arch === 'arm64' ? 'arm64' : 'x86_64', version,
})
export const compare = (a, b) => { const [x, y] = [a, b].map(v => String(v).split(/[.-]/).map(n => parseInt(n, 10) || 0)); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0); return 0 }

/* The last rule that fits decides. No rule fits: not allowed. No rules: allowed. */
export const allowed = (rules, sys, features = {}) => {
    if (!rules?.length) return true
    let yes = false
    for (const { action, os, features: asked } of rules) {
        const fits = (!os || ((!os.name || os.name === sys.os) && (!os.arch || os.arch === sys.arch) && (!os.version || new RegExp(os.version).test(sys.version))
            && (!os.versionRange || ((!os.versionRange.min || compare(sys.version, os.versionRange.min) >= 0) && (!os.versionRange.max || compare(sys.version, os.versionRange.max) < 0)))))
            && Object.entries(asked ?? {}).every(([k, v]) => !!features[k] === v)
        if (fits) yes = action === 'allow'
    }
    return yes
}

export const place = (name, ending = 'jar') => {
    const [group, artifact, version, classifier] = name.split('@')[0].split(':')
    if (!group || !artifact || !version) throw new LauncherError('BAD_INPUT', `library ${name}`)
    return `${group.replaceAll('.', '/')}/${artifact}/${version}/${artifact}-${version}${classifier ? `-${classifier}` : ''}.${name.split('@')[1] ?? ending}`
}
const family = name => { const [group, artifact, , classifier] = name.split('@')[0].split(':'); return `${group}:${artifact}:${classifier ?? ''}` }

export class Versions {
    constructor(root, sys = system(), addresses = {}) { this.root = root; this.system = sys; this.addresses = { manifest: MANIFEST, fabric: FABRIC, assets: ASSETS, ...addresses } }
    path(...parts) { return inside(this.root, ...parts) }

    /* Ten minutes old is new enough. Without internet the list of last time has to do. */
    async list(signal) {
        if (this.known && Date.now() - this.asked < 6e5) return this.known
        const at = join(this.root, 'versions', 'list.json')
        try {
            const list = await ask(this.addresses.manifest, { signal, ...this.offline && { tries: 1, wait: 5000 } })
            if (!Array.isArray(list?.versions)) throw new LauncherError('SERVER_DOWN', 'The list of versions is empty')
            this.known = list; this.asked = Date.now()
            await save(at, list)
        } catch (error) {
            if (error.code === 'CANCELLED') throw error
            const old = this.known ?? await load(at)
            if (!old) throw error
            return old
        }
        return this.known
    }
    /* A file that describes something. It is kept, and asked for only when it is missing or not the right one */
    async sheet(path, url, sha1, signal, tries) {
        if (sha1 ? await hash(path).catch(() => null) === sha1 : await load(path)) return load(path)
        for (let i = 1; ; i++) {
            const text = await ask(url, { signal, text: true, tries })
            if (!sha1 || hashOf(text) === sha1) { await save(path, text); return JSON.parse(text) }
            if (i >= 3) throw new LauncherError('CHECKSUM', url)
        }
    }
    async version(id, signal) {
        const at = this.path('versions', id, `${id}.json`)
        const entry = (await this.list(signal).catch(error => { if (error.code === 'CANCELLED') throw error; return null }))?.versions.find(x => x.id === id)
        if (!entry) { const old = await load(at); if (old) return old; throw new LauncherError(this.known ? 'VERSION_GONE' : 'OFFLINE', id) }
        return this.sheet(at, entry.url, entry.sha1, signal).catch(async error => { const old = error.code === 'OFFLINE' && await load(at); if (old) return old; throw error })
    }
    /* Builds of Fabric for a version, the newest stable one first. An empty list: there is none */
    async fabric(id, signal) {
        const list = await ask(`${this.addresses.fabric}/${encodeURIComponent(id)}`, { signal }).catch(error => { if (error.code === 'NOT_FOUND' || error.status === 400) return []; throw error })
        return [...list.filter(x => x.loader.stable), ...list.filter(x => !x.loader.stable)].map(x => x.loader.version)
    }
    async withFabric(id, build, signal) {
        const name = `fabric-loader-${build}-${id}`
        const extra = await this.sheet(this.path('versions', name, `${name}.json`), `${this.addresses.fabric}/${encodeURIComponent(id)}/${encodeURIComponent(build)}/profile/json`, null, signal)
        // libraries without a checksum in the sheet have it in a small file next to them
        for (const one of extra.libraries) if (!one.sha1) one.sha1 = (await this.sum(new URL(place(one.name), one.url).href, signal))
        const base = await this.version(id, signal)
        const taken = new Set(extra.libraries.map(x => family(x.name)))
        return { ...base, mainClass: extra.mainClass, libraries: [...extra.libraries, ...base.libraries.filter(x => !taken.has(family(x.name)))],
            arguments: base.arguments && { ...base.arguments, jvm: [...base.arguments.jvm, ...extra.arguments?.jvm ?? []], game: [...base.arguments.game, ...extra.arguments?.game ?? []] },
            moreJvm: base.arguments ? [] : extra.arguments?.jvm ?? [] }
    }
    async sum(url, signal) {
        const at = this.path('versions', 'sums.json')
        this.sums ??= await load(at, {})
        if (!this.sums[url]) {
            const text = (await ask(`${url}.sha1`, { signal, text: true })).trim().slice(0, 40)
            if (!/^[0-9a-f]{40}$/.test(text)) throw new LauncherError('SERVER_DOWN', `${url}.sha1`)
            this.sums[url] = text; await save(at, this.sums)
        }
        return this.sums[url]
    }

    /* Everything on the disk that a version needs: files to download, the class path, and the archives with native code */
    files(version, id) {
        const client = { ...version.downloads.client, path: this.path('versions', id, `${id}.jar`) }
        const files = [client], classpath = [], natives = []
        for (const one of version.libraries) {
            if (!allowed(one.rules, this.system)) continue
            const artifact = one.downloads?.artifact
            const native = one.natives?.[this.system.os]?.replace('${arch}', this.system.arch === 'x86' ? '32' : '64')
            if (native) {
                const found = one.downloads?.classifiers?.[native]
                if (found) { const file = { ...found, path: this.path('libraries', found.path) }; files.push(file); natives.push({ path: file.path, exclude: one.extract?.exclude ?? [] }) }
            }
            if (artifact) { const file = { url: artifact.url, sha1: artifact.sha1, size: artifact.size, path: this.path('libraries', artifact.path) }; files.push(file); if (!native) classpath.push(file.path) }
            else if (!one.downloads && one.url) { const way = place(one.name); const file = { url: new URL(way, one.url).href, sha1: one.sha1, size: one.size, path: this.path('libraries', way) }; files.push(file); classpath.push(file.path) }
        }
        classpath.push(client.path)
        const log = version.logging?.client
        if (log) files.push({ url: log.file.url, sha1: log.file.sha1, size: log.file.size, path: this.path('assets', 'log_configs', log.file.id) })
        return { files: files.map(({ url, sha1, size, path }) => ({ url, sha1, size, path })), classpath: [...new Set(classpath)], natives, log: log && { argument: log.argument, path: this.path('assets', 'log_configs', log.file.id) } }
    }
    async assets(version, signal) {
        const { id, url, sha1 } = version.assetIndex
        const index = await this.sheet(this.path('assets', 'indexes', `${id}.json`), url, sha1, signal, 5)
        const list = Object.entries(index.objects).map(([name, { hash: sum, size }]) => {
            if (!/^[0-9a-f]{40}$/.test(sum)) throw new LauncherError('BAD_INPUT', `asset ${name}`)
            return { name, url: `${this.addresses.assets}/${sum.slice(0, 2)}/${sum}`, sha1: sum, size, path: this.path('assets', 'objects', sum.slice(0, 2), sum) }
        })
        return { id, list, legacy: !!(index.virtual || index.map_to_resources), resources: !!index.map_to_resources }
    }
}
