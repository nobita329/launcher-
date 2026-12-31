/* Makes a piece of a world out of a few waves, so that the map has something to paint in the pictures and in the tests. */
import { deflateSync } from 'node:zlib'
import { TAG, nbt, writeNbt } from '../src/addons/lib/nbt.js'

const { compound, list, string, int, byte } = nbt, longArray = value => ({ type: TAG.LONG_ARRAY, value })
const PALETTE = ['air', 'stone', 'dirt', 'grass_block', 'water', 'sand', 'oak_leaves', 'snow_block'], SEA = 63
const high = (x, z) => Math.round(66 + 13 * Math.sin(x / 97 + 1) * Math.cos(z / 121) + 9 * Math.sin((x + z) / 47) + 5 * Math.cos((x - 2 * z) / 31) + 2 * Math.sin(x / 9) * Math.sin(z / 11))
const tree = (x, z) => { const n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return n - Math.floor(n) }
/* One file of 32 by 32 chunks. `chunks` is how many of them are there, for a world that has only been walked a little */
export const region = async (rx, rz, chunks = 32) => {
    const parts = [], head = Buffer.alloc(8192)
    let at = 2
    for (let cz = 0; cz < 32; cz++) for (let cx = 0; cx < 32; cx++) {
        if (Math.hypot(cx - 16, cz - 16) > chunks) continue
        const heights = new Int16Array(256), leaves = new Uint8Array(256)
        for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) { const wx = (rx * 32 + cx) * 16 + x, wz = (rz * 32 + cz) * 16 + z; heights[z * 16 + x] = high(wx, wz); leaves[z * 16 + x] = heights[z * 16 + x] > 67 && heights[z * 16 + x] < 84 && tree(wx >> 2, wz >> 2) > .8 ? 1 : 0 }
        const sections = []
        for (let s = 2; s < 7; s++) {
            const data = new BigInt64Array(256)
            for (let i = 0; i < 256; i++) {
                let low = 0, up = 0
                for (let j = 0; j < 16; j++) {
                    const n = i * 16 + j, y = s * 16 + (n >> 8), here = n & 255, top = heights[here], block = y > top ? (y <= SEA ? 4 : leaves[here] && y <= top + 4 && y > top + 2 ? 6 : 0) : y === top ? (top <= SEA + 1 ? 5 : top > 86 ? 7 : 3) : y > top - 3 ? 2 : 1
                    if (j < 8) low |= block << (j * 4); else up |= block << ((j - 8) * 4)
                }
                data[i] = BigInt.asIntN(64, (BigInt(up >>> 0) << 32n) | BigInt(low >>> 0))
            }
            sections.push(compound({ Y: byte(s), block_states: compound({ palette: list(10, PALETTE.map(x => compound({ Name: string(`minecraft:${x}`) }))), data: longArray(data) }), biomes: compound({ palette: list(8, [string(rx < 0 ? 'minecraft:forest' : 'minecraft:plains')]) }) }))
        }
        const body = deflateSync(Buffer.from(await writeNbt(compound({ DataVersion: int(4189), Status: string('minecraft:full'), xPos: int(rx * 32 + cx), zPos: int(rz * 32 + cz), yPos: int(-4), sections: list(10, sections) }), 'none')), { level: 1 }), whole = Buffer.alloc(Math.ceil((body.length + 5) / 4096) * 4096)
        whole.writeUInt32BE(body.length + 1, 0); whole[4] = 2; body.copy(whole, 5); parts.push(whole)
        head.writeUInt32BE(at << 8 | whole.length / 4096, (cz * 32 + cx) * 4); at += whole.length / 4096
    }
    return Buffer.concat([head, ...parts])
}
