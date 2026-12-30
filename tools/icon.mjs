/* Makes build/icon.png and build/icon.ico: the sign of the launcher, drawn for every size on whole pixels. Needed only when it should change. */
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
import paths from '../src/ui/icons.js'
import { fileURLToPath } from 'node:url'
const b = await chromium.launch(), p = await b.newPage()
const draw = size => p.evaluate(([size, d]) => {
    const c = document.createElement('canvas'); c.width = c.height = size
    const g = c.getContext('2d'), cut = Math.max(1, Math.round(size / 9)), edge = size >= 48 ? Math.round(size / 32) : 0
    // square cut corners, as in the theme
    const plate = (o, colour) => { g.fillStyle = colour; const s = size - 2 * o; g.fillRect(o + cut, o, s - 2 * cut, s); g.fillRect(o, o + cut, s, s - 2 * cut) }
    if (edge) plate(0, '#111113')
    plate(edge, '#f4f4f5')
    const wide = size * (size < 32 ? .74 : .62), k = wide / 24
    g.translate((size - wide) / 2, (size - wide) / 2); g.scale(k, k)
    g.strokeStyle = '#111113'; g.lineWidth = size < 32 ? 2.6 : 2.2; g.lineCap = g.lineJoin = 'round'; g.stroke(new Path2D(d))
    return { pixels: [...g.getImageData(0, 0, size, size).data], png: c.toDataURL('image/png').split(',')[1] }
}, [size, paths.cloud])
const picture = (size, { pixels, png }) => {
    if (size === 256) return Buffer.from(png, 'base64')
    // small sizes as plain bitmaps: every version of Windows reads them
    const head = Buffer.alloc(40), row = Math.ceil(size / 32) * 4, data = Buffer.alloc(size * size * 4), mask = Buffer.alloc(row * size)
    head.writeUInt32LE(40, 0); head.writeInt32LE(size, 4); head.writeInt32LE(size * 2, 8); head.writeUInt16LE(1, 12); head.writeUInt16LE(32, 14); head.writeUInt32LE(data.length + mask.length, 20)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const from = (y * size + x) * 4, to = ((size - 1 - y) * size + x) * 4
        data[to] = pixels[from + 2]; data[to + 1] = pixels[from + 1]; data[to + 2] = pixels[from]; data[to + 3] = pixels[from + 3]
        if (!pixels[from + 3]) mask[(size - 1 - y) * row + (x >> 3)] |= 128 >> (x & 7)
    }
    return Buffer.concat([head, data, mask])
}
const list = []
for (const size of [16, 20, 24, 32, 40, 48, 64, 128, 256]) list.push([size, picture(size, await draw(size))])
const top = Buffer.alloc(6 + 16 * list.length); top.writeUInt16LE(1, 2); top.writeUInt16LE(list.length, 4)
let at = top.length
list.forEach(([size, data], i) => { const o = 6 + 16 * i; top[o] = top[o + 1] = size % 256; top.writeUInt16LE(1, o + 4); top.writeUInt16LE(32, o + 6); top.writeUInt32LE(data.length, o + 8); top.writeUInt32LE(at, o + 12); at += data.length })
const out = fileURLToPath(new URL('../build/', import.meta.url))
writeFileSync(`${out}icon.ico`, Buffer.concat([top, ...list.map(x => x[1])]))
writeFileSync(`${out}icon.png`, Buffer.from((await draw(512)).png, 'base64'))
await b.close()
