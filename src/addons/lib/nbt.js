// NBT, the binary format of level.dat, player files and chunks (Java Edition: big-endian).
// Tags keep their exact type, so a file can be read, changed in one place and written back
// without disturbing anything else.
import { deflate, inflateAuto } from './inflate.js';
export const TAG = {
    END: 0,
    BYTE: 1,
    SHORT: 2,
    INT: 3,
    LONG: 4,
    FLOAT: 5,
    DOUBLE: 6,
    BYTE_ARRAY: 7,
    STRING: 8,
    LIST: 9,
    COMPOUND: 10,
    INT_ARRAY: 11,
    LONG_ARRAY: 12,
};
/** Thrown for data that is not valid NBT. The message says where reading stopped. */
export class NbtError extends Error {
}
const MAX_DEPTH = 512;
const decodeString = (bytes, start, end) => {
    // Modified UTF-8: like UTF-8, but NUL is two bytes and astral characters are surrogate pairs.
    let out = '';
    let i = start;
    while (i < end) {
        const a = bytes[i++];
        if (a < 0x80)
            out += String.fromCharCode(a);
        else if ((a & 0xe0) === 0xc0)
            out += String.fromCharCode(((a & 0x1f) << 6) | (bytes[i++] & 0x3f));
        else if ((a & 0xf0) === 0xe0) {
            out += String.fromCharCode(((a & 0x0f) << 12) | ((bytes[i] & 0x3f) << 6) | (bytes[i + 1] & 0x3f));
            i += 2;
        }
        else
            out += '\uFFFD';
    }
    return out;
};
class Reader {
    bytes;
    view;
    pos = 0;
    constructor(bytes) {
        this.bytes = bytes;
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    need(count) {
        if (count < 0 || this.pos + count > this.bytes.length) {
            throw new NbtError(`The data ends unexpectedly (at byte ${this.pos}).`);
        }
    }
    u8() {
        this.need(1);
        return this.bytes[this.pos++];
    }
    string() {
        this.need(2);
        const length = this.view.getUint16(this.pos);
        this.pos += 2;
        this.need(length);
        const text = decodeString(this.bytes, this.pos, this.pos + length);
        this.pos += length;
        return text;
    }
    length(unit) {
        this.need(4);
        const length = this.view.getInt32(this.pos);
        this.pos += 4;
        if (length < 0)
            throw new NbtError(`Negative length at byte ${this.pos - 4}.`);
        this.need(length * unit);
        return length;
    }
    payload(type, depth) {
        const view = this.view;
        switch (type) {
            case TAG.BYTE:
                this.need(1);
                return { type, value: view.getInt8(this.pos++) };
            case TAG.SHORT: {
                this.need(2);
                const value = view.getInt16(this.pos);
                this.pos += 2;
                return { type, value };
            }
            case TAG.INT: {
                this.need(4);
                const value = view.getInt32(this.pos);
                this.pos += 4;
                return { type, value };
            }
            case TAG.LONG: {
                this.need(8);
                const value = view.getBigInt64(this.pos);
                this.pos += 8;
                return { type, value };
            }
            case TAG.FLOAT: {
                this.need(4);
                const value = view.getFloat32(this.pos);
                this.pos += 4;
                return { type, value };
            }
            case TAG.DOUBLE: {
                this.need(8);
                const value = view.getFloat64(this.pos);
                this.pos += 8;
                return { type, value };
            }
            case TAG.BYTE_ARRAY: {
                const length = this.length(1);
                const value = new Int8Array(length);
                value.set(new Int8Array(this.bytes.buffer, this.bytes.byteOffset + this.pos, length));
                this.pos += length;
                return { type, value };
            }
            case TAG.STRING:
                return { type, value: this.string() };
            case TAG.LIST: {
                if (depth > MAX_DEPTH)
                    throw new NbtError('The data is nested too deeply.');
                const of = this.u8();
                this.need(4);
                const length = view.getInt32(this.pos);
                this.pos += 4;
                if (length > 0 && of === TAG.END)
                    throw new NbtError(`A list of nothing at byte ${this.pos}.`);
                if (length > this.bytes.length - this.pos)
                    throw new NbtError(`Impossible list length at byte ${this.pos}.`);
                const value = [];
                for (let i = 0; i < length; i++)
                    value.push(this.payload(of, depth + 1));
                return { type, of, value };
            }
            case TAG.COMPOUND: {
                if (depth > MAX_DEPTH)
                    throw new NbtError('The data is nested too deeply.');
                const value = Object.create(null);
                for (;;) {
                    const child = this.u8();
                    if (child === TAG.END)
                        break;
                    const name = this.string();
                    value[name] = this.payload(child, depth + 1);
                }
                return { type, value };
            }
            case TAG.INT_ARRAY: {
                const length = this.length(4);
                const value = new Int32Array(length);
                for (let i = 0; i < length; i++)
                    value[i] = view.getInt32(this.pos + i * 4);
                this.pos += length * 4;
                return { type, value };
            }
            case TAG.LONG_ARRAY: {
                const length = this.length(8);
                const value = new Array(length);
                for (let i = 0; i < length; i++)
                    value[i] = view.getBigInt64(this.pos + i * 8);
                this.pos += length * 8;
                return { type, value };
            }
            default:
                throw new NbtError(`Unknown tag type ${type} at byte ${this.pos}.`);
        }
    }
}
/** Parses uncompressed NBT. Returns the root compound and its (normally empty) name. */
export const parseNbt = (raw) => {
    const reader = new Reader(raw);
    const type = reader.u8();
    if (type !== TAG.COMPOUND)
        throw new NbtError('This is not an NBT file (it does not start with a compound).');
    const name = reader.string();
    return { name, root: reader.payload(TAG.COMPOUND, 0) };
};
/** Reads an NBT file as it sits on disk: gzip, zlib or uncompressed. Returns the root compound. */
export const readNbt = async (bytes) => parseNbt(await inflateAuto(bytes)).root;
class Writer {
    buffer = new Uint8Array(4096);
    view = new DataView(this.buffer.buffer);
    pos = 0;
    room(count) {
        if (this.pos + count <= this.buffer.length)
            return;
        let size = this.buffer.length * 2;
        while (size < this.pos + count)
            size *= 2;
        const next = new Uint8Array(size);
        next.set(this.buffer);
        this.buffer = next;
        this.view = new DataView(next.buffer);
    }
    u8(value) {
        this.room(1);
        this.buffer[this.pos++] = value;
    }
    i32(value) {
        this.room(4);
        this.view.setInt32(this.pos, value);
        this.pos += 4;
    }
    string(text) {
        const out = [];
        for (let i = 0; i < text.length; i++) {
            const c = text.charCodeAt(i);
            if (c !== 0 && c < 0x80)
                out.push(c);
            else if (c < 0x800)
                out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
            else
                out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
        }
        if (out.length > 0xffff)
            throw new NbtError('A text value is too long to store.');
        this.room(2 + out.length);
        this.view.setUint16(this.pos, out.length);
        this.buffer.set(out, this.pos + 2);
        this.pos += 2 + out.length;
    }
    payload(tag) {
        const { type, value } = tag;
        switch (type) {
            case TAG.BYTE:
                this.room(1);
                this.view.setInt8(this.pos++, value);
                break;
            case TAG.SHORT:
                this.room(2);
                this.view.setInt16(this.pos, value);
                this.pos += 2;
                break;
            case TAG.INT:
                this.i32(value);
                break;
            case TAG.LONG:
                this.room(8);
                this.view.setBigInt64(this.pos, BigInt.asIntN(64, BigInt(value)));
                this.pos += 8;
                break;
            case TAG.FLOAT:
                this.room(4);
                this.view.setFloat32(this.pos, value);
                this.pos += 4;
                break;
            case TAG.DOUBLE:
                this.room(8);
                this.view.setFloat64(this.pos, value);
                this.pos += 8;
                break;
            case TAG.BYTE_ARRAY:
                this.i32(value.length);
                this.room(value.length);
                this.buffer.set(new Uint8Array(value.buffer, value.byteOffset, value.length), this.pos);
                this.pos += value.length;
                break;
            case TAG.STRING:
                this.string(String(value));
                break;
            case TAG.LIST:
                this.u8(value.length ? tag.of : tag.of || TAG.END);
                this.i32(value.length);
                for (const item of value)
                    this.payload(item);
                break;
            case TAG.COMPOUND:
                for (const key of Object.keys(value)) {
                    const child = value[key];
                    this.u8(child.type);
                    this.string(key);
                    this.payload(child);
                }
                this.u8(TAG.END);
                break;
            case TAG.INT_ARRAY:
                this.i32(value.length);
                this.room(value.length * 4);
                for (let i = 0; i < value.length; i++)
                    this.view.setInt32(this.pos + i * 4, value[i]);
                this.pos += value.length * 4;
                break;
            case TAG.LONG_ARRAY:
                this.i32(value.length);
                this.room(value.length * 8);
                for (let i = 0; i < value.length; i++)
                    this.view.setBigInt64(this.pos + i * 8, BigInt.asIntN(64, BigInt(value[i])));
                this.pos += value.length * 8;
                break;
            default:
                throw new NbtError(`Cannot write tag type ${type}.`);
        }
    }
    result() {
        return this.buffer.slice(0, this.pos);
    }
}
/** Serialises a root compound as uncompressed NBT. */
export const encodeNbt = (root, name = '') => {
    if (root.type !== TAG.COMPOUND)
        throw new NbtError('The root of an NBT file must be a compound.');
    const writer = new Writer();
    writer.u8(TAG.COMPOUND);
    writer.string(name);
    writer.payload(root);
    return writer.result();
};
/** Serialises a root compound the way the game stores files: gzip by default. */
export const writeNbt = (root, compression = 'gzip') => {
    const raw = encodeNbt(root);
    return compression === 'none' ? Promise.resolve(raw) : deflate(raw, compression);
};
const steps = (path) => (Array.isArray(path) ? path : path.split('.'));
/**
 * Finds a tag by path: at(root, 'Data.Version.Name'). List items are addressed by index ('Inventory.0').
 * For keys that contain a dot pass an array: at(root, ['Data', 'Bukkit.Version']). Returns undefined when absent.
 */
export const at = (root, path) => {
    let current = root;
    for (const step of steps(path)) {
        if (!current)
            return undefined;
        if (current.type === TAG.COMPOUND)
            current = current.value[String(step)];
        else if (current.type === TAG.LIST)
            current = current.value[Number(step)];
        else
            return undefined;
    }
    return current;
};
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const longToJs = (value) => value <= MAX_SAFE && value >= -MAX_SAFE ? Number(value) : value.toString();
/** Converts a tag to plain JavaScript values. Longs become numbers when exact, otherwise decimal strings. */
export const toPlain = (tag) => {
    if (!tag)
        return undefined;
    switch (tag.type) {
        case TAG.LONG:
            return longToJs(tag.value);
        case TAG.BYTE_ARRAY:
        case TAG.INT_ARRAY:
            return Array.from(tag.value);
        case TAG.LONG_ARRAY:
            return tag.value.map(longToJs);
        case TAG.LIST:
            return tag.value.map(toPlain);
        case TAG.COMPOUND: {
            const out = {};
            for (const key of Object.keys(tag.value))
                out[key] = toPlain(tag.value[key]);
            return out;
        }
        default:
            return tag.value;
    }
};
/** Number at a path (bytes, shorts, ints, floats, doubles and longs), or the fallback. */
export const num = (root, path, fallback = 0) => {
    const tag = at(root, path);
    if (!tag)
        return fallback;
    if (tag.type === TAG.LONG)
        return Number(tag.value);
    return typeof tag.value === 'number' ? tag.value : fallback;
};
/** Text at a path, or the fallback. Numbers are converted. */
export const str = (root, path, fallback = '') => {
    const tag = at(root, path);
    if (!tag || tag.type === TAG.COMPOUND || tag.type === TAG.LIST)
        return fallback;
    return String(tag.value);
};
/** Constructors for writing values. */
export const nbt = {
    byte: (value) => ({
        type: TAG.BYTE,
        value: typeof value === 'boolean' ? (value ? 1 : 0) : value,
    }),
    short: (value) => ({ type: TAG.SHORT, value }),
    int: (value) => ({ type: TAG.INT, value }),
    long: (value) => ({ type: TAG.LONG, value: BigInt(value) }),
    float: (value) => ({ type: TAG.FLOAT, value }),
    double: (value) => ({ type: TAG.DOUBLE, value }),
    string: (value) => ({ type: TAG.STRING, value }),
    list: (of, value) => ({ type: TAG.LIST, of, value }),
    compound: (value = {}) => ({ type: TAG.COMPOUND, value }),
    intArray: (value) => ({ type: TAG.INT_ARRAY, value: Int32Array.from(value) }),
};
/** Sets the tag at a path inside compounds (the parent compounds must exist). Returns false when they do not. */
export const setAt = (root, path, tag) => {
    const parts = steps(path);
    const parent = at(root, parts.slice(0, -1));
    if (!parent || parent.type !== TAG.COMPOUND)
        return false;
    parent.value[String(parts[parts.length - 1])] = tag;
    return true;
};
/** Removes the tag at a path. Returns true when something was removed. */
export const removeAt = (root, path) => {
    const parts = steps(path);
    const parent = at(root, parts.slice(0, -1));
    const key = String(parts[parts.length - 1]);
    if (!parent || parent.type !== TAG.COMPOUND || !(key in parent.value))
        return false;
    delete parent.value[key];
    return true;
};
