/* Downloads many files at the same time. A file counts only when its checksum is right: until then it has another name,
   and a wrong one is thrown away and fetched again. */
import { createHash, randomBytes } from 'node:crypto'
import { chmod, mkdir, open, rm, stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import { LauncherError, cancelled, known } from './errors.js'
import { free, hash, swap } from './files.js'
import { pause, who } from './net.js'

const STALL = 30000
const many = async (list, parallel, run) => {
    let next = 0
    await Promise.all(Array.from({ length: Math.min(parallel, list.length) }, async () => { while (next < list.length) await run(list[next++]) }))
}
const sumOf = item => item.sha512 ? ['sha512', item.sha512] : item.sha1 ? ['sha1', item.sha1] : null

/* Which files are not there or not right. `deep` reads every file and compares the checksum, otherwise the size has to do. */
export const missing = async (items, { deep = false, signal, seen = () => {} } = {}) => {
    const wanted = new Map(items.map(x => [x.path, x]))
    const out = []
    await many([...wanted.values()], deep ? 6 : 48, async item => {
        if (signal?.aborted) throw cancelled()
        const info = await stat(item.path).catch(() => null)
        let fine = !!info?.isFile() && (item.size === undefined || info.size === item.size)
        const sum = sumOf(item)
        if (fine && sum && (deep || item.size === undefined)) fine = await hash(item.path, sum[0]) === sum[1]
        if (!fine) out.push(item)
        seen(item.size ?? 0)
    })
    return out
}

const one = async (item, signal, count) => {
    const draft = `${item.path}.${randomBytes(4).toString('hex')}.part`
    const stop = new AbortController()
    let timer
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(new Error('stalled')), STALL) }
    let got = 0
    let file
    try {
        alive()
        const answer = await fetch(item.url, { headers: { 'user-agent': who() }, signal: AbortSignal.any([signal, stop.signal]) })
        if (!answer.ok || !answer.body) { await answer.body?.cancel(); throw Object.assign(new LauncherError('SERVER_DOWN', `${new URL(item.url).host} answered ${answer.status}`), { status: answer.status }) }
        await mkdir(dirname(item.path), { recursive: true })
        file = await open(draft, 'w')
        const sum = sumOf(item)
        const check = sum && createHash(sum[0])
        for await (const part of answer.body) {
            alive()
            let at = 0
            while (at < part.length) at += (await file.write(part, at)).bytesWritten
            check?.update(part)
            got += part.length
            count(part.length)
        }
        await file.close(); file = null
        if ((item.size !== undefined && got !== item.size) || (check && check.digest('hex') !== sum[1])) throw new LauncherError('CHECKSUM', item.url)
        if (item.executable && process.platform !== 'win32') await chmod(draft, 0o755)
        await swap(draft, item.path)
    } catch (error) {
        count(-got)
        await file?.close().catch(() => {})
        await rm(draft, { force: true }).catch(() => {})
        if (signal.aborted) throw cancelled()
        if (stop.signal.aborted) throw new LauncherError('OFFLINE', `${new URL(item.url).host} stopped sending`)
        throw known(error)
    } finally { clearTimeout(timer) }
}

/* progress({ done, total, speed }) comes at most five times a second */
export const download = async (items, { root, signal, progress = () => {}, parallel = 16 } = {}) => {
    if (!items.length) return
    for (const item of items) if (!item.url.startsWith('https://') && !item.url.startsWith('http://127.0.0.1:')) throw new LauncherError('BAD_INPUT', `not a safe address: ${item.url}`)
    const total = items.reduce((sum, x) => sum + (x.size ?? 0), 0)
    const room = await free(root)
    const need = total + 100e6
    if (room < need) throw new LauncherError('DISK_FULL', { need, free: room })
    const stop = new AbortController()
    const all = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal
    let done = 0
    let told = 0
    const marks = [[Date.now(), 0]]
    const count = bytes => {
        done += bytes
        const now = Date.now()
        if (now - told < 200) return
        told = now
        marks.push([now, done])
        while (marks.length > 2 && now - marks[0][0] > 4000) marks.shift()
        const time = now - marks[0][0]
        progress({ done, total: Math.max(total, done), speed: time > 800 ? Math.max(0, (done - marks[0][1]) / time * 1000) : 0 })
    }
    progress({ done: 0, total, speed: 0 })
    // the large ones first, so that no single one is left over at the end
    const queue = [...items].sort((a, b) => (b.size ?? 0) - (a.size ?? 0))
    try {
        await many(queue, parallel, async item => {
            for (let i = 1; ; i++) {
                if (all.aborted) throw cancelled()
                try { return await one(item, all, count) }
                catch (error) {
                    const again = error.code === 'CHECKSUM' || error.code === 'OFFLINE' || (error.code === 'SERVER_DOWN' && (error.status >= 500 || error.status === 429))
                    if (!again || i >= 3) throw error
                    await pause(500 * 3 ** (i - 1), all)
                }
            }
        })
    } catch (error) {
        stop.abort()
        throw signal?.aborted ? cancelled() : error
    }
    progress({ done: total, total, speed: 0 })
}
