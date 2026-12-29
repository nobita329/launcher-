/* The Java that Mojang names for a version, from the same place as the official launcher gets it. */
import { execFile } from 'node:child_process'
import { access, mkdir, rm, symlink } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { LauncherError } from './errors.js'
import { inside, load, save } from './files.js'
import { ask } from './net.js'
import { download, missing } from './download.js'

export const RUNTIMES = 'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json'
export const platforms = ({ os, arch }) => os === 'windows' ? (arch === 'arm64' ? ['windows-arm64', 'windows-x64'] : arch === 'x86' ? ['windows-x86'] : ['windows-x64'])
    : os === 'osx' ? (arch === 'arm64' ? ['mac-os-arm64', 'mac-os'] : ['mac-os']) : arch === 'x86' ? ['linux-i386'] : arch === 'arm64' ? [] : ['linux']

/* "1.8.0_202" is 8, "25.0.5" is 25 */
export const major = text => { const found = /version "(?:1\.)?(\d+)/.exec(text); return found ? Number(found[1]) : null }
/* Windows has two of them: javaw opens no black window but prints nothing, so questions go to java */
const console = path => /^javaw\.exe$/i.test(basename(path)) ? join(dirname(path), 'java.exe') : path
export const probe = path => new Promise(yes => execFile(console(path), ['-version'], { timeout: 20000, windowsHide: true }, (error, out, err) => yes(error ? null : major(`${out}${err}`))))

export class Java {
    constructor(root, sys, address = RUNTIMES) { this.root = root; this.system = sys; this.address = address }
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
            const old = error.code === 'OFFLINE' && await load(at)
            if (old) return old.files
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
    async ready(version, { signal, deep, progress, own }) {
        if (own) return this.own(own, version)
        const component = version.javaVersion?.component ?? 'jre-legacy'
        const home = inside(this.root, 'java', component)
        const all = Object.entries(await this.files(component, signal))
        const list = all.filter(([, x]) => x.type === 'file').map(([way, x]) => ({ ...x.downloads.raw, executable: x.executable, path: inside(home, way) }))
        await download(await missing(list, { signal, deep }), { root: this.root, signal, progress })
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
