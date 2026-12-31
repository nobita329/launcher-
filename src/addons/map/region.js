// Reads Minecraft "Anvil" region files (r.<x>.<z>.mca) for the map. Grown out of lib/anvil.ts: this version also
// returns the biome of every column, looks under the roof of the Nether, and reads chunks written by 1.16 and 1.17
// and chunks packed with LZ4. It has no DOM dependency, so it runs in a worker, on the page and in tests.
import { inflate } from '../lib/inflate.js';
/** Blocks along one side of a region. */
export const REGION_SIZE = 512;
/** Biomes are stored per 4 x 4 blocks; this is their count along one side of a region. */
export const BIOME_SIZE = 128;
/** Marks a column without a block (nothing generated, or open void) in `RegionData.blocks`. */
export const NO_BLOCK = 0xffff;
/** Region coordinates from a file name such as "r.-1.2.mca", or null for any other file. */
export const regionCoords = (name) => {
    const match = /^r\.(-?\d{1,7})\.(-?\d{1,7})\.mca$/.exec(name);
    return match ? [parseInt(match[1], 10), parseInt(match[2], 10)] : null;
};
/** True when this browser can unpack region files. */
export const canReadRegions = () => typeof globalThis.DecompressionStream === 'function';
// Large parts of a chunk the map never looks at. Skipping them unread makes a region several times faster.
const IGNORED = new Set([
    'block_entities',
    'TileEntities',
    'Entities',
    'entities',
    'structures',
    'Structures',
    'block_ticks',
    'fluid_ticks',
    'TileTicks',
    'LiquidTicks',
    'PostProcessing',
    'BlockLight',
    'SkyLight',
    'CarvingMasks',
    'ChunkBukkitValues',
    'blending_data',
]);
const MAX_DEPTH = 64;
/** Minimal NBT reader. Long arrays become Int32Array pairs: [high, low, high, low, ...]. Byte arrays are dropped. */
class Reader {
    bytes;
    view;
    decoder = new TextDecoder();
    pos = 0;
    constructor(bytes) {
        this.bytes = bytes;
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    root() {
        if (this.view.getUint8(this.pos++) !== 10)
            throw new Error('Not a compound');
        this.string();
        return this.payload(10, 0);
    }
    string() {
        const length = this.view.getUint16(this.pos);
        const start = this.pos + 2;
        const end = start + length;
        if (end > this.bytes.length)
            throw new Error('Text runs past the end');
        this.pos = end;
        let out = '';
        for (let i = start; i < end; i++) {
            const code = this.bytes[i];
            if (code > 127)
                return this.decoder.decode(this.bytes.subarray(start, end));
            out += String.fromCharCode(code);
        }
        return out;
    }
    count(width) {
        const length = this.view.getInt32(this.pos);
        this.pos += 4;
        if (length < 0 || length * width > this.bytes.length - this.pos)
            throw new Error('Bad length');
        return length;
    }
    skip(type, depth) {
        if (depth > MAX_DEPTH)
            throw new Error('Nested too deeply');
        const fixed = [0, 1, 2, 4, 8, 4, 8][type];
        // count() moves the position itself, so its result has to be known before adding to it.
        if (fixed)
            this.pos += fixed;
        else if (type === 8)
            this.pos += 2 + this.view.getUint16(this.pos);
        else if (type === 7 || type === 11 || type === 12) {
            const width = type === 7 ? 1 : type === 11 ? 4 : 8;
            const length = this.count(width);
            this.pos += length * width;
        }
        else if (type === 9) {
            const inner = this.view.getUint8(this.pos++);
            const length = this.count(inner === 0 ? 0 : 1);
            if (inner !== 0)
                for (let i = 0; i < length; i++)
                    this.skip(inner, depth + 1);
        }
        else if (type === 10) {
            for (let inner = this.view.getUint8(this.pos++); inner !== 0; inner = this.view.getUint8(this.pos++)) {
                this.pos += 2 + this.view.getUint16(this.pos);
                this.skip(inner, depth + 1);
            }
        }
        else
            throw new Error(`Unknown tag ${type}`);
    }
    payload(type, depth) {
        const view = this.view;
        if (depth > MAX_DEPTH)
            throw new Error('Nested too deeply');
        switch (type) {
            case 1:
                return view.getInt8(this.pos++);
            case 2:
                this.pos += 2;
                return view.getInt16(this.pos - 2);
            case 3:
                this.pos += 4;
                return view.getInt32(this.pos - 4);
            case 8:
                return this.string();
            case 9: {
                const inner = view.getUint8(this.pos++);
                const length = this.count(inner === 0 ? 0 : 1);
                const list = [];
                if (inner !== 0)
                    for (let i = 0; i < length; i++)
                        list.push(this.payload(inner, depth + 1));
                return list;
            }
            case 10: {
                const compound = Object.create(null);
                for (let inner = view.getUint8(this.pos++); inner !== 0; inner = view.getUint8(this.pos++)) {
                    const name = this.string();
                    if (IGNORED.has(name))
                        this.skip(inner, depth + 1);
                    else
                        compound[name] = this.payload(inner, depth + 1);
                }
                return compound;
            }
            case 11: {
                const length = this.count(4);
                const out = new Int32Array(length);
                for (let i = 0; i < length; i++, this.pos += 4)
                    out[i] = view.getInt32(this.pos);
                return out;
            }
            case 12: {
                const length = this.count(8);
                const out = new Int32Array(length * 2);
                for (let i = 0; i < out.length; i++, this.pos += 4)
                    out[i] = view.getInt32(this.pos);
                return out;
            }
            default:
                this.skip(type, depth);
                return null;
        }
    }
}
/** Value at `index` of a packed long array (as high/low pairs) whose entries never span two longs. */
export const readPacked = (longs, index, bits) => {
    const perLong = Math.floor(64 / bits);
    const slot = Math.floor(index / perLong);
    const at = slot * 2;
    if (at + 1 >= longs.length)
        return 0;
    const offset = (index - slot * perLong) * bits;
    const mask = (1 << bits) - 1;
    const high = longs[at];
    const low = longs[at + 1];
    if (offset >= 32)
        return (high >>> (offset - 32)) & mask;
    if (offset + bits <= 32)
        return (low >>> offset) & mask;
    return ((low >>> offset) | (high << (32 - offset))) & mask;
};
/** Unpacks one LZ4 block into `out`, starting at `at`. Throws when the data does not fit together. */
const lz4Block = (source, out, at) => {
    let from = 0;
    let to = at;
    const extend = (length) => {
        let byte = 255;
        while (byte === 255) {
            if (from >= source.length)
                throw new Error('Damaged LZ4 data');
            byte = source[from++];
            length += byte;
        }
        return length;
    };
    while (from < source.length) {
        const token = source[from++];
        let literals = token >> 4;
        if (literals === 15)
            literals = extend(literals);
        if (from + literals > source.length || to + literals > out.length)
            throw new Error('Damaged LZ4 data');
        out.set(source.subarray(from, from + literals), to);
        from += literals;
        to += literals;
        if (from >= source.length)
            break;
        const distance = source[from] | (source[from + 1] << 8);
        from += 2;
        let match = token & 15;
        if (match === 15)
            match = extend(match);
        match += 4;
        if (!distance || to - distance < at || to + match > out.length)
            throw new Error('Damaged LZ4 data');
        for (let i = 0; i < match; i++, to++)
            out[to] = out[to - distance];
    }
    return to;
};
const MAX_CHUNK_BYTES = 32 * 1024 * 1024;
/**
 * Unpacks the LZ4 stream the game writes with "region-file-compression=lz4": blocks with a 21 byte header
 * ("LZ4Block", method, packed size, size, checksum). Throws on damaged data. Checksums are not verified.
 */
export const unpackLz4 = (data) => {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const parts = [];
    let total = 0;
    for (let pos = 0; pos + 21 <= data.length;) {
        if (String.fromCharCode(...Array.from(data.subarray(pos, pos + 8))) !== 'LZ4Block')
            throw new Error('Not LZ4 data');
        const packed = view.getInt32(pos + 9, true);
        const size = view.getInt32(pos + 13, true);
        const start = pos + 21;
        if (packed < 0 || size < 0 || start + packed > data.length)
            throw new Error('Damaged LZ4 data');
        if (size === 0)
            break;
        total += size;
        if (total > MAX_CHUNK_BYTES)
            throw new Error('Chunk is too large');
        parts.push({ method: data[pos + 8] & 0xf0, start, packed, size });
        pos = start + packed;
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const part of parts) {
        const source = data.subarray(part.start, part.start + part.packed);
        if (part.method === 0x10)
            out.set(source.subarray(0, part.size), at);
        else
            lz4Block(source, out.subarray(0, at + part.size), at);
        at += part.size;
    }
    return out;
};
const unpack = async (raw, compression) => {
    if (compression === 2)
        return inflate(raw, 'deflate');
    if (compression === 1)
        return inflate(raw, 'gzip');
    if (compression === 3)
        return raw;
    if (compression === 4)
        return unpackLz4(raw);
    throw new Error('Unknown compression');
};
/** Hands out a small number for every distinct name. */
class Names {
    list = [];
    index = new Map();
    id(name) {
        const short = name.startsWith('minecraft:') ? name.slice(10) : name;
        let id = this.index.get(short);
        if (id === undefined) {
            if (this.list.length >= NO_BLOCK)
                return 0;
            id = this.list.length;
            this.list.push(short);
            this.index.set(short, id);
        }
        return id;
    }
}
const bitsFor = (count) => Math.ceil(Math.log2(Math.max(1, count)));
/** Bits per entry of a 256-entry heightmap, worked out from its length so taller worlds work too. */
const heightBits = (longs) => {
    const count = longs.length / 2;
    return count ? Math.floor(64 / Math.ceil(256 / count)) : 9;
};
/**
 * Reads one region file. Never rejects because of a damaged chunk: such chunks are counted in `skipped`.
 * `onProgress` gets values from 0 to 1. The work is split into rows of chunks with a pause between them, so it
 * can also run on the page itself without freezing it.
 */
export const readRegion = async (bytes, mode, onProgress) => {
    const blocks = new Uint16Array(REGION_SIZE * REGION_SIZE).fill(NO_BLOCK);
    const heights = new Int16Array(REGION_SIZE * REGION_SIZE);
    const depths = new Uint8Array(REGION_SIZE * REGION_SIZE);
    const biomes = new Uint16Array(BIOME_SIZE * BIOME_SIZE).fill(NO_BLOCK);
    const names = new Names();
    const biomeNames = new Names();
    const AIR = names.id('air');
    const skipOver = new Set([AIR, names.id('cave_air'), names.id('void_air')]);
    const wet = new Set(['water', 'seagrass', 'tall_seagrass', 'kelp', 'kelp_plant', 'bubble_column'].map((n) => names.id(n)));
    let chunks = 0;
    let skipped = 0;
    const file = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const readChunk = async (index, offset) => {
        if (offset + 5 > bytes.length)
            throw new Error('Chunk lies outside the file');
        const length = file.getUint32(offset);
        if (length <= 1 || offset + 4 + length > bytes.length)
            throw new Error('Chunk lies outside the file');
        const root = new Reader(await unpack(bytes.subarray(offset + 5, offset + 4 + length), file.getUint8(offset + 4))).root();
        // 1.16 and 1.17 wrap everything in "Level"; older formats pack blocks differently and are not supported.
        const old = root.Level;
        if (old && !(root.DataVersion >= 2529))
            throw new Error('Old chunk format');
        const chunk = old || root;
        const status = String(chunk.Status || 'full').replace('minecraft:', '');
        const list = chunk.sections || chunk.Sections;
        if (status !== 'full' || !Array.isArray(list))
            return false;
        const sections = new Map();
        let top = -Infinity;
        let bottom = Infinity;
        for (const item of list) {
            const states = item.block_states || (item.Palette && { palette: item.Palette, data: item.BlockStates });
            if (!states || !Array.isArray(states.palette) || typeof item.Y !== 'number')
                continue;
            const palette = states.palette.map((entry) => names.id(String(entry.Name)));
            const biomeList = item.biomes && Array.isArray(item.biomes.palette) ? item.biomes.palette : null;
            bottom = Math.min(bottom, item.Y);
            if (!palette.every((id) => skipOver.has(id)))
                top = Math.max(top, item.Y);
            sections.set(item.Y, {
                palette,
                data: palette.length > 1 ? states.data || null : null,
                bits: Math.max(4, bitsFor(palette.length)),
                biomes: biomeList && biomeList.map((name) => biomeNames.id(String(name))),
                biomeData: (item.biomes && item.biomes.data) || null,
                biomeBits: biomeList ? Math.max(1, bitsFor(biomeList.length)) : 1,
            });
        }
        if (top === -Infinity)
            return true; // A finished chunk of nothing but air (the End is full of them).
        const blockAt = (x, y, z) => {
            const section = sections.get(y >> 4);
            if (!section)
                return AIR;
            if (!section.data)
                return section.palette[0];
            const id = section.palette[readPacked(section.data, ((y & 15) << 8) | (z << 4) | x, section.bits)];
            return id === undefined ? AIR : id;
        };
        const minY = typeof chunk.yPos === 'number' && !old ? chunk.yPos * 16 : Math.min(0, bottom * 16);
        const maxY = top * 16 + 15;
        const maps = chunk.Heightmaps || {};
        const surface = maps.WORLD_SURFACE;
        const floor = maps.OCEAN_FLOOR;
        const surfaceBits = surface && surface.length ? heightBits(surface) : 0;
        const floorBits = floor && floor.length ? heightBits(floor) : 0;
        const baseX = (index % 32) * 16;
        const baseZ = Math.floor(index / 32) * 16;
        for (let z = 0; z < 16; z++) {
            for (let x = 0; x < 16; x++) {
                const column = z * 16 + x;
                let y = maxY;
                if (mode === 'roofed') {
                    // Start under the roof, go down through solid rock to the first open space, then to its floor.
                    const start = Math.min(maxY, minY + 126);
                    y = start;
                    while (y > minY && !skipOver.has(blockAt(x, y, z)))
                        y--;
                    if (y <= minY)
                        y = Math.min(start, minY + 100); // Solid all the way: show the rock.
                }
                else if (surface && surfaceBits) {
                    const stored = readPacked(surface, column, surfaceBits) + minY - 1;
                    if (stored < minY)
                        continue;
                    y = Math.min(maxY, stored);
                }
                let id = blockAt(x, y, z);
                while (skipOver.has(id) && y > minY)
                    id = blockAt(x, --y, z);
                if (skipOver.has(id))
                    continue;
                const pixel = (baseZ + z) * REGION_SIZE + baseX + x;
                blocks[pixel] = id;
                heights[pixel] = y;
                if (wet.has(id)) {
                    let depth = 1;
                    if (floor && floorBits && mode === 'surface') {
                        depth = y - (readPacked(floor, column, floorBits) + minY - 1);
                    }
                    depths[pixel] = Math.max(1, Math.min(255, depth));
                }
                if ((x & 3) === 1 && (z & 3) === 1) {
                    const section = sections.get(y >> 4);
                    if (section && section.biomes) {
                        const cell = (((y & 15) >> 2) << 4) | ((z >> 2) << 2) | (x >> 2);
                        const biome = section.biomes[section.biomes.length > 1 && section.biomeData
                            ? readPacked(section.biomeData, cell, section.biomeBits)
                            : 0];
                        if (biome !== undefined)
                            biomes[((baseZ + z) >> 2) * BIOME_SIZE + ((baseX + x) >> 2)] = biome;
                    }
                }
            }
        }
        return true;
    };
    if (bytes.length >= 8192) {
        for (let start = 0; start < 1024; start += 32) {
            const row = [];
            for (let i = start; i < start + 32; i++) {
                const offset = (file.getUint32(i * 4) >>> 8) * 4096;
                if (!offset)
                    continue;
                row.push(readChunk(i, offset).then((drawn) => {
                    if (drawn)
                        chunks++;
                }, () => {
                    skipped++;
                }));
            }
            if (row.length)
                await Promise.all(row);
            onProgress && onProgress((start + 32) / 1024);
        }
    }
    return { blocks, names: names.list, heights, depths, biomes, biomeNames: biomeNames.list, chunks, skipped };
};
