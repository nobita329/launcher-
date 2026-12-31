/* Writes a zip file, one file after the other and never a whole world in memory. More than 4 GB and more than 65535 files are
   allowed (Zip64). zip.js reads it again. */
import { createReadStream } from 'node:fs'
import { mkdir, open, readFile, readdir, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { crc32, createDeflateRaw, deflateRawSync } from 'node:zlib'
import { cancelled, LauncherError } from './errors.js'
import { swap } from './files.js'

const BIG = 0xffffffff
/* Files up to this size go in one piece. A world has thousands of them, and each one alone would cost more time than its content */
const SMALL = 65536
/* Every file below a folder: [{ way, path, size, time }]. `skip` gets the way of a file or folder */
export const walk = async (root, skip = () => false, from = '') => {
    const out = []
    for (const one of await readdir(join(root, from), { withFileTypes: true }).catch(error => { if (error.code === 'ENOENT') return []; throw error })) {
        const way = from ? `${from}/${one.name}` : one.name
        // links could lead anywhere
        if (one.isSymbolicLink() || skip(way)) continue
        if (one.isDirectory()) out.push(...await walk(root, skip, way))
        else if (one.isFile()) { const info = await stat(join(root, way)).catch(() => null); if (info) out.push({ way, path: join(root, way), size: info.size, time: info.mtimeMs }) }
    }
    return out
}
export const sizeOf = async root => (await walk(root).catch(() => [])).reduce((sum, x) => sum + x.size, 0)

const when = time => { const d = new Date(time); return [d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, Math.max(0, d.getFullYear() - 1980) << 9 | d.getMonth() + 1 << 5 | d.getDate()] }

/* files: [{ way, path } or { way, data }] */
export const pack = async (path, files, { signal, progress = () => {} } = {}) => {
    await mkdir(dirname(path), { recursive: true })
    const draft = `${path}.part`, out = await open(draft, 'w'), list = []
    const total = files.reduce((sum, x) => sum + (x.size ?? x.data?.length ?? 0), 0)
    let at = 0, done = 0, told = 0
    const write = async (data, where) => { let n = 0; while (n < data.length) n += (await out.write(data, n, data.length - n, where + n)).bytesWritten }
    // what was packed and is not on the disk yet
    let ready = [], waiting = 0
    const flush = async () => { if (waiting) await write(Buffer.concat(ready), at - waiting); ready = []; waiting = 0 }
    try {
        for (const one of files) {
            if (signal?.aborted) throw cancelled()
            const name = Buffer.from(one.way), head = 30 + name.length, start = at
            let sum = 0, full = 0, packed = 0
            const count = data => { sum = crc32(data, sum); full += data.length; done += data.length; if (Date.now() - told > 200) { told = Date.now(); progress({ done, total: Math.max(total, done), speed: 0 }) } }
            const piece = one.data !== undefined ? Buffer.from(one.data) : one.size <= SMALL ? await readFile(one.path) : null
            let inside = null
            if (piece) { count(piece); inside = piece.length > 100 ? deflateRawSync(piece, { level: 1 }) : piece; packed = inside.length }
            else {
                await flush()
                const squeeze = createDeflateRaw({ level: 1 }), source = createReadStream(one.path)
                source.on('data', count); source.once('error', error => squeeze.destroy(error)); source.pipe(squeeze)
                for await (const part of squeeze) { if (signal?.aborted) throw cancelled(); await write(part, at + head + packed); packed += part.length }
            }
            if (full > BIG || packed > BIG) throw new LauncherError('UNKNOWN', `${one.way} is too large for a backup`)
            const [hour, day] = when(one.time ?? Date.now()), local = Buffer.alloc(30)
            local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(inside && inside === piece ? 0 : 8, 8); local.writeUInt16LE(hour, 10); local.writeUInt16LE(day, 12)
            local.writeUInt32LE(sum, 14); local.writeUInt32LE(packed, 18); local.writeUInt32LE(full, 22); local.writeUInt16LE(name.length, 26)
            if (inside) { ready.push(local, name, inside); waiting += head + packed } else await write(Buffer.concat([local, name]), start)
            const extra = start >= BIG ? Buffer.alloc(12) : Buffer.alloc(0)
            if (extra.length) { extra.writeUInt16LE(1, 0); extra.writeUInt16LE(8, 2); extra.writeBigUInt64LE(BigInt(start), 4) }
            const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(extra.length ? 45 : 20, 4); local.copy(entry, 6, 4, 28)
            entry.writeUInt16LE(extra.length, 30); entry.writeUInt32LE(Math.min(start, BIG), 42)
            list.push(entry, name, extra)
            at += head + packed
            if (waiting > 1e6) await flush()
        }
        await flush()
        const middle = Buffer.concat(list), count = files.length, end = []
        if (count > 0xfffe || at >= BIG) {
            const large = Buffer.alloc(76); large.writeUInt32LE(0x06064b50, 0); large.writeBigUInt64LE(44n, 4); large.writeUInt16LE(45, 12); large.writeUInt16LE(45, 14)
            large.writeBigUInt64LE(BigInt(count), 24); large.writeBigUInt64LE(BigInt(count), 32); large.writeBigUInt64LE(BigInt(middle.length), 40); large.writeBigUInt64LE(BigInt(at), 48)
            large.writeUInt32LE(0x07064b50, 56); large.writeBigUInt64LE(BigInt(at + middle.length), 64); large.writeUInt32LE(1, 72)
            end.push(large)
        }
        const last = Buffer.alloc(22); last.writeUInt32LE(0x06054b50, 0); last.writeUInt16LE(Math.min(count, 0xffff), 8); last.writeUInt16LE(Math.min(count, 0xffff), 10); last.writeUInt32LE(middle.length, 12); last.writeUInt32LE(Math.min(at, BIG), 16)
        await write(Buffer.concat([middle, ...end, last]), at)
        await out.close()
        await swap(draft, path)
    } catch (error) { await out.close().catch(() => {}); await rm(draft, { force: true }); throw error }
    progress({ done: total, total, speed: 0 })
    return (await stat(path)).size
}
