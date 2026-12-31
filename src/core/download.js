/* Downloads many files at the same time. A file counts only when its checksum is right: until then it has another name,
   and a wrong one is thrown away and fetched again. */
import { createHash, randomBytes } from 'node:crypto'
import { chmod, mkdir, open, rm, stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import { LauncherError, cancelled, known } from './errors.js'
import { free, hash, swap } from './files.js'
import { pause, who } from './net.js'

const STALL = 30000
/* A line that breaks for a moment is no reason to give up a large download: it goes on by itself when something arrived within this time */
const PATIENCE = 120000
/* When one fails nothing new begins, and it is over only when the others that were on their way have ended too */
export const many = async (list, parallel, run) => {
    let next = 0, failed = null
    await Promise.all(Array.from({ length: Math.min(parallel, list.length) }, async () => { while (!failed && next < list.length) try { await run(list[next++]) } catch (error) { failed ??= { error } } }))
    if (failed) throw failed.error
}
const sumOf = item => { const kind = ['sha512', 'sha256', 'sha1', 'md5'].find(x => item[x]); return kind ? [kind, item[kind]] : null }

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

/* `part` is what has arrived of the file so far: { draft, got, check }. After a line that broke the next try goes on behind it */
const drop = async (part, count) => { count(-part.got); part.got = 0; if (part.draft) await rm(part.draft, { force: true }).catch(() => {}) }
const one = async (item, signal, count, found, part) => {
    const draft = part.draft ??= `${item.path}.${randomBytes(4).toString('hex')}.part`
    const stop = new AbortController()
    let timer
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(new Error('stalled')), STALL) }
    let file
    try {
        alive()
        const answer = await fetch(item.url, { headers: { 'user-agent': who(), ...part.got && { range: `bytes=${part.got}-` } }, signal: AbortSignal.any([signal, stop.signal]) })
        const goesOn = part.got > 0 && answer.status === 206 && !!answer.headers.get('content-range')?.startsWith(`bytes ${part.got}-`)
        // Not every place can begin in the middle. Then the file comes from its beginning
        if (part.got && !goesOn && (answer.ok || answer.status === 416)) {
            await drop(part, count)
            if (answer.status !== 200) { await answer.body?.cancel(); throw Object.assign(new LauncherError('SERVER_DOWN', `${new URL(item.url).host} does not go on with a file`), { status: 500 }) }
        }
        if (!answer.ok || !answer.body) { await answer.body?.cancel(); throw Object.assign(new LauncherError('SERVER_DOWN', `${new URL(item.url).host} answered ${answer.status}`), { status: answer.status }) }
        // Some places name the size only here
        if (item.size === undefined) found(item, Number(answer.headers.get('content-length')) || 0)
        await mkdir(dirname(item.path), { recursive: true })
        file = await open(draft, goesOn ? 'a' : 'w')
        const sum = sumOf(item)
        if (!goesOn) part.check = sum && createHash(sum[0])
        const { check } = part
        for await (const data of answer.body) {
            alive()
            let at = 0
            while (at < data.length) at += (await file.write(data, at)).bytesWritten
            check?.update(data)
            part.got += data.length
            count(data.length)
        }
        await file.close(); file = null
        if ((item.size !== undefined && part.got !== item.size) || (check && check.digest('hex') !== sum[1])) throw new LauncherError('CHECKSUM', item.url)
        if (item.executable && process.platform !== 'win32') await chmod(draft, 0o755)
        await swap(draft, item.path)
    } catch (error) {
        await file?.close().catch(() => {})
        if (signal.aborted) throw cancelled()
        if (stop.signal.aborted) throw new LauncherError('OFFLINE', `${new URL(item.url).host} stopped sending`)
        throw known(error)
    } finally { clearTimeout(timer) }
}

/* progress({ done, total, speed, waiting }) comes at most five times a second. `waiting`: the line is gone and it tries again */
export const download = async (items, { root, signal, progress = () => {}, parallel = 16, patience = PATIENCE } = {}) => {
    if (!items.length) return
    for (const item of items) if (!item.url.startsWith('https://') && !item.url.startsWith('http://127.0.0.1:')) throw new LauncherError('BAD_INPUT', `not a safe address: ${item.url}`)
    let total = items.reduce((sum, x) => sum + (x.size ?? 0), 0)
    const late = new Set(), found = (item, size) => { if (!late.has(item)) { late.add(item); total += size } }
    const room = await free(root)
    const need = total + 100e6
    if (room < need) throw new LauncherError('DISK_FULL', { need, free: room })
    const stop = new AbortController()
    const all = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal
    let done = 0
    let told = 0
    let lately = 0
    let waiting = false
    const marks = [[Date.now(), 0]]
    const count = bytes => {
        done += bytes
        const now = Date.now()
        if (bytes > 0) { lately = now; if (waiting) { waiting = false; told = 0 } }
        if (now - told < 200) return
        told = now
        marks.push([now, done])
        while (marks.length > 2 && now - marks[0][0] > 4000) marks.shift()
        const time = now - marks[0][0]
        progress({ done, total: Math.max(total, done), speed: time > 800 ? Math.max(0, (done - marks[0][1]) / time * 1000) : 0, waiting })
    }
    progress({ done: 0, total, speed: 0 })
    // the large ones first, so that no single one is left over at the end
    const queue = [...items].sort((a, b) => (b.size ?? 0) - (a.size ?? 0))
    // The first problem is the one to tell about. The other downloads are stopped by it, and take their half files away
    let first = null
    try {
        await many(queue, parallel, async item => {
            const part = { draft: null, got: 0, check: null }
            for (let i = 1, breaks = 0; ; i++) {
                if (all.aborted) throw cancelled()
                try { return await one(item, all, count, found, part) }
                catch (error) {
                    // What arrived before the line broke is good, and is checked with the rest at the end. A damaged file is not
                    if (error.code !== 'OFFLINE' && !(error.code === 'SERVER_DOWN' && error.status !== undefined)) await drop(part, count)
                    const again = error.code === 'CHECKSUM' || error.code === 'OFFLINE' || (error.code === 'SERVER_DOWN' && (error.status >= 500 || error.status === 429))
                    if (error.code === 'OFFLINE' && !all.aborted && Date.now() - lately < patience) {
                        if (!waiting) { waiting = true; progress({ done: Math.max(0, done), total: Math.max(total, done), speed: 0, waiting }) }
                        i--
                        await pause(Math.min(4000, 500 * 2 ** breaks++), all).catch(async error => { await drop(part, count); throw error })
                        continue
                    }
                    if (!again || i >= 3 || all.aborted) { first ??= error; stop.abort(); await drop(part, count); throw error }
                    await pause(500 * 3 ** (i - 1), all).catch(async error => { await drop(part, count); throw error })
                }
            }
        })
    } catch (error) { throw signal?.aborted ? cancelled() : first ?? error }
    progress({ done: total, total, speed: 0, waiting: false })
}
