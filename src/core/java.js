/* The Java that Mojang names for a version, from the same place as the official launcher gets it. */
import { execFile } from 'node:child_process'
import { access, copyFile, mkdir, readdir, rm, symlink } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { LauncherError } from './errors.js'
import { hash, inside, load, save, swap } from './files.js'
import { ask } from './net.js'
import { cancelled } from './errors.js'
import { download, many, missing } from './download.js'

export const RUNTIMES = 'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json'
export const platforms = ({ os, arch }) => os === 'windows' ? (arch === 'arm64' ? ['windows-arm64', 'windows-x64'] : arch === 'x86' ? ['windows-x86'] : ['windows-x64'])
    : os === 'osx' ? (arch === 'arm64' ? ['mac-os-arm64', 'mac-os'] : ['mac-os']) : arch === 'x86' ? ['linux-i386'] : arch === 'arm64' ? [] : ['linux']

/* "1.8.0_202" is 8, "25.0.5" is 25 */
export const major = text => { const found = /version "(?:1\.)?(\d+)/.exec(text); return found ? Number(found[1]) : null }
/* Windows has two of them: javaw opens no black window but prints nothing, so questions go to java */
const console = path => /^javaw\.exe$/i.test(basename(path)) ? join(dirname(path), 'java.exe') : path
export const probe = path => new Promise(yes => execFile(console(path), ['-version'], { timeout: 20000, windowsHide: true }, (error, out, err) => yes(error ? null : major(`${out}${err}`))))

export class Java {
    /* `packed` is the folder with the Java that came along in the installer (tools/java.mjs), if there is one */
    constructor(root, sys, address = RUNTIMES, packed = null) { this.root = root; this.system = sys; this.address = address; this.packed = packed }
    program(component) {
        const home = inside(this.root, 'java', component)
        return this.system.os === 'windows' ? join(home, 'bin', 'javaw.exe') : this.system.os === 'osx' ? join(home, 'jre.bundle', 'Contents', 'Home', 'bin', 'java') : join(home, 'bin', 'java')
    }
    async own(path, version) {
        try { await access(path) } catch { throw new LauncherError('JAVA_MISSING', path) }
        const has = await probe(path)
        if (!has) throw new LauncherError('JAVA_OWN_BROKEN', path)
        const need = version?.javaVersion?.majorVersion ?? 8
        if (version && has < need) throw new LauncherError('JAVA_OLD', { version: version.id, need, has })
        return path
    }
    async files(component, signal) {
        const at = join(this.root, 'java', `${component}.json`)
        let entry
        try {
            const all = await ask(this.address, { signal })
            entry = platforms(this.system).map(x => all[x]?.[component]?.[0]).find(Boolean)
            if (!entry) throw new LauncherError('JAVA_NONE', `${component} for ${this.system.os} ${this.system.arch}`)
        } catch (error) {
            if (error.code !== 'OFFLINE') throw error
            const old = await load(at)
            if (old) return old.files
            const along = this.packed && await load(inside(this.packed, `${component}.json`))
            if (along) { await save(at, along); return along.files }
            throw error
        }
        const old = await load(at)
        if (old?.name === entry.version.name) return old.files
        const { files } = await ask(entry.manifest.url, { signal })
        // A new release of the same Java: nothing of the old one may stay between its files
        if (old) await rm(inside(this.root, 'java', component), { recursive: true, force: true })
        await save(at, { name: entry.version.name, files })
        return files
    }
    /* Takes what came along in the installer, and gives back what still has to be downloaded. The checksum decides, not the name:
       a file that Mojang has changed since, or that is damaged, is fetched like before */
    async unpack(list, signal) {
        if (!this.packed || !list.length) return list
        this.along ??= (async () => {
            const found = new Map()
            for (const name of await readdir(this.packed).catch(() => [])) if (name.endsWith('.json'))
                for (const [way, x] of Object.entries((await load(join(this.packed, name)))?.files ?? {})) if (x.type === 'file') found.set(x.downloads.raw.sha1, inside(this.packed, name.slice(0, -5), way))
            return found
        })()
        const along = await this.along, left = []
        await many(list, 6, async item => {
            if (signal?.aborted) throw cancelled()
            const from = along.get(item.sha1), draft = `${item.path}.along.part`
            try {
                if (!from) throw new Error('not in there')
                await mkdir(dirname(item.path), { recursive: true })
                await copyFile(from, draft)
                if (await hash(draft) !== item.sha1) throw new Error('damaged')
                await swap(draft, item.path)
            } catch { await rm(draft, { force: true }).catch(() => {}); left.push(item) }
        })
        return left
    }
    async ready(version, { signal, deep, progress, own }) {
        if (own) return this.own(own, version)
        const component = version.javaVersion?.component ?? 'jre-legacy'
        const home = inside(this.root, 'java', component)
        const all = Object.entries(await this.files(component, signal))
        const list = all.filter(([, x]) => x.type === 'file').map(([way, x]) => ({ ...x.downloads.raw, executable: x.executable, path: inside(home, way) }))
        await download(await this.unpack(await missing(list, { signal, deep }), signal), { root: this.root, signal, progress })
        for (const [way, x] of all) if (x.type === 'link') {
            const at = inside(home, way)
            inside(home, join(dirname(way), x.target))
            await mkdir(dirname(at), { recursive: true })
            await symlink(x.target, at).catch(error => { if (error.code !== 'EEXIST') throw error })
        }
        const program = this.program(component)
        if (this.tested !== program) {
            if (!await probe(program)) { await rm(home, { recursive: true, force: true }); await rm(`${home}.json`, { force: true }); throw new LauncherError('JAVA_BROKEN', program) }
            this.tested = program
        }
        return program
    }
}
