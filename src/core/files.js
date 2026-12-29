/* Files: written completely or not at all, and never outside the folder they belong to. */
import { createHash, randomBytes } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readFile, rename, rm, statfs, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { LauncherError } from './errors.js'

/* Joins a path that came from a server. Names like ../../x or C:\x are refused. */
export const inside = (root, ...parts) => {
    const path = resolve(root, join(...parts))
    const way = relative(resolve(root), path)
    if (!way || way === '..' || way.startsWith(`..${sep}`) || isAbsolute(way) || parts.some(x => String(x).includes('\0'))) throw new LauncherError('BAD_INPUT', `path ${parts.join('/')}`)
    return path
}
/* Windows sometimes holds a new file for a moment (virus scanner), so a rename gets a few chances */
export const swap = async (from, to) => {
    for (let i = 0; ; i++) {
        try { return await rename(from, to) }
        catch (error) {
            if (i >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) { await rm(from, { force: true }); throw error }
            await new Promise(go => setTimeout(go, 60 * 2 ** i))
        }
    }
}
/* One file at a time and in order, so that an older state never lands on top of a newer one */
const lines = new Map()
export const save = (path, data) => {
    const text = typeof data === 'string' || Buffer.isBuffer(data) ? data : `${JSON.stringify(data, null, 2)}\n`
    const next = (lines.get(path) ?? Promise.resolve()).then(() => write(path, text))
    const calm = next.catch(() => {})
    lines.set(path, calm)
    calm.then(() => { if (lines.get(path) === calm) lines.delete(path) })
    return next
}
const write = async (path, text) => {
    await mkdir(dirname(path), { recursive: true })
    const draft = `${path}.${randomBytes(4).toString('hex')}.part`
    try { await writeFile(draft, text) }
    catch (error) { await rm(draft, { force: true }); throw error }
    await swap(draft, path)
}
export const load = async (path, instead = null) => {
    let text
    try { text = await readFile(path, 'utf8') } catch (error) { if (error.code === 'ENOENT') return instead; throw error }
    try { return JSON.parse(text) } catch { return instead }
}
export const hash = (path, kind = 'sha1') => new Promise((yes, no) => {
    const sum = createHash(kind)
    createReadStream(path).on('error', no).on('data', x => sum.update(x)).on('end', () => yes(sum.digest('hex')))
})
export const hashOf = (data, kind = 'sha1') => createHash(kind).update(data).digest('hex')
export const free = async path => {
    for (let at = resolve(path); ; at = dirname(at)) {
        try { const s = await statfs(at); return s.bavail * s.bsize }
        catch (error) { if (error.code !== 'ENOENT' || at === dirname(at)) return Infinity }
    }
}
