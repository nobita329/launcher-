/* Reads a zip file: enough for the native libraries that old versions of the game bring in jar files. */
import { open } from 'node:fs/promises'
import { promisify } from 'node:util'
import { inflateRaw } from 'node:zlib'
import { LauncherError } from './errors.js'

const inflate = promisify(inflateRaw)
const MOST = 256e6
export const unzip = async (path, wanted, use, { most = MOST } = {}) => {
    const file = await open(path, 'r')
    try {
        const { size } = await file.stat()
        const read = async (at, length) => {
            if (at < 0 || length < 0 || at + length > size) throw new LauncherError('CHECKSUM', `${path} is not a whole zip file`)
            const data = Buffer.alloc(length); await file.read(data, 0, length, at); return data
        }
        const tail = await read(Math.max(0, size - 65557), Math.min(size, 65557))
        const end = tail.lastIndexOf(Buffer.from('PK\x05\x06'))
        if (end < 0) throw new LauncherError('CHECKSUM', `${path} is not a zip file`)
        let [count, length, start] = [tail.readUInt16LE(end + 10), tail.readUInt32LE(end + 12), tail.readUInt32LE(end + 16)]
        // More files or bytes than the old numbers can say: then a second, longer end stands in front of the first
        if ((count === 0xffff || start === 0xffffffff) && end >= 20 && tail.readUInt32LE(end - 20) === 0x07064b50) {
            const large = await read(Number(tail.readBigUInt64LE(end - 12)), 56)
            if (large.readUInt32LE(0) !== 0x06064b50) throw new LauncherError('CHECKSUM', `${path} is damaged`)
            ;[count, length, start] = [32, 40, 48].map(x => Number(large.readBigUInt64LE(x)))
        }
        const list = await read(start, length)
        for (let i = 0, at = 0; i < count; i++) {
            if (at + 46 > list.length || list.readUInt32LE(at) !== 0x02014b50) throw new LauncherError('CHECKSUM', `${path} is damaged`)
            const [kind, packed, full] = [list.readUInt16LE(at + 10), list.readUInt32LE(at + 20), list.readUInt32LE(at + 24)]
            const [n, extra, note] = [list.readUInt16LE(at + 28), list.readUInt16LE(at + 30), list.readUInt16LE(at + 32)]
            let place = list.readUInt32LE(at + 42)
            const name = list.toString('utf8', at + 46, at + 46 + n)
            if (place === 0xffffffff) for (let k = at + 46 + n; k + 4 <= at + 46 + n + extra; k += 4 + list.readUInt16LE(k + 2)) if (list.readUInt16LE(k) === 1) place = Number(list.readBigUInt64LE(k + 4 + (full === 0xffffffff ? 8 : 0) + (packed === 0xffffffff ? 8 : 0)))
            at += 46 + n + extra + note
            if (name.endsWith('/') || !wanted(name)) continue
            if (full > most) throw new LauncherError('CHECKSUM', `${name} is too large`)
            const head = await read(place, 30)
            const data = await read(place + 30 + head.readUInt16LE(26) + head.readUInt16LE(28), packed)
            await use(name, kind === 0 ? data : await inflate(data, { maxOutputLength: most }))
        }
    } finally { await file.close() }
}
