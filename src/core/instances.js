/* Instances: one folder each, with instance.json for the launcher and minecraft/ for the game. */
import { randomBytes } from 'node:crypto'
import { mkdir, readdir } from 'node:fs/promises'
import { LauncherError } from './errors.js'
import { inside, load, save } from './files.js'

const ID = /^[a-z0-9][a-z0-9-]{0,60}$/
export const text = (value, most = 40) => {
    const clean = typeof value === 'string' ? value.replace(/\p{Cc}|(?![\u200c\u200d])\p{Cf}/gu, '').trim().slice(0, most) : ''
    if (!clean) throw new LauncherError('BAD_INPUT', 'A name is missing')
    return clean
}
const NAME = /^[\w.+ -]{1,64}$/
export const versionName = value => { if (typeof value !== 'string' || !NAME.test(value) || value.includes('..')) throw new LauncherError('BAD_INPUT', 'version'); return value }
const loaderOf = value => value ? { kind: 'fabric', version: versionName(value.version) } : null
export const memoryOf = value => { if (!Number.isInteger(value) || value < 512 || value > 262144) throw new LauncherError('BAD_INPUT', 'memory'); return value }
/* Options for Java. The ones that load other programs are refused */
export const jvmOf = value => { const list = (Array.isArray(value) ? value : String(value ?? '').split(/\s+/)).filter(Boolean); if (list.length > 60 || list.some(x => !/^-(XX:|X(?!bootclasspath|runjdwp)|D)[\w.:+=\-/,%]{1,200}$/.test(x))) throw new LauncherError('JAVA_OPTIONS'); return list }

export class Instances {
    constructor(root) { this.root = root; this.all = new Map() }
    folder(id) { if (!ID.test(id ?? '') || !this.all.has(id)) throw new LauncherError('BAD_INPUT', 'instance'); return inside(this.root, 'instances', id) }
    game(id) { return inside(this.folder(id), 'minecraft') }
    log(id) { return inside(this.folder(id), 'launcher-log.txt') }
    async read() {
        this.all.clear()
        const names = await readdir(inside(this.root, 'instances')).catch(() => [])
        for (const id of names.filter(x => ID.test(x))) {
            const one = await load(inside(this.root, 'instances', id, 'instance.json')).catch(() => null)
            try { if (one) this.all.set(id, { id, name: text(one.name), version: versionName(one.version), loader: loaderOf(one.loader), memory: one.memory ? memoryOf(one.memory) : null, jvm: jvmOf(one.jvm), created: Number(one.created) || Date.now(), played: Number(one.played) || null, crashed: !!one.crashed }) } catch { /* not one of ours */ }
        }
        return this.list()
    }
    list() { return [...this.all.values()].sort((a, b) => (b.played ?? b.created) - (a.played ?? a.created)) }
    get(id) { const one = this.all.get(id); if (!one) throw new LauncherError('BAD_INPUT', 'instance'); return one }
    async keep(one) { this.all.set(one.id, one); const { id, ...rest } = one; await save(inside(this.root, 'instances', id, 'instance.json'), rest); return one }
    async create({ name, version, loader }) {
        const clean = text(name)
        const base = clean.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
        const one = { id: `${base ? `${base}-` : 'instance-'}${randomBytes(3).toString('hex')}`, name: clean, version: versionName(version), loader: loaderOf(loader), memory: null, jvm: [], created: Date.now(), played: null, crashed: false }
        await mkdir(inside(this.root, 'instances', one.id, 'minecraft'), { recursive: true })
        return this.keep(one)
    }
    async change(id, patch) {
        const next = { ...this.get(id) }
        if ('name' in patch) next.name = text(patch.name)
        if ('version' in patch) next.version = versionName(patch.version)
        if ('loader' in patch) next.loader = loaderOf(patch.loader)
        if ('memory' in patch) next.memory = patch.memory === null ? null : memoryOf(patch.memory)
        if ('jvm' in patch) next.jvm = jvmOf(patch.jvm)
        for (const key of ['played', 'crashed']) if (key in patch) next[key] = patch[key]
        return this.keep(next)
    }
}
