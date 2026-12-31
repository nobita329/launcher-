// Compression through the browser's built-in streams (no library needed).
const streams = () => ({
    Decompression: globalThis.DecompressionStream,
    Compression: globalThis.CompressionStream,
});
const pipe = async (data, transform) => {
    const stream = new Blob([data]).stream().pipeThrough(transform);
    return new Uint8Array(await new Response(stream).arrayBuffer());
};
/**
 * Unpacks compressed bytes. 'deflate' is zlib-wrapped data (region chunks), 'deflate-raw' is the bare
 * stream used inside zip files, 'gzip' is what level.dat and old logs use. Rejects on corrupt input
 * and on browsers too old to have DecompressionStream.
 */
export const inflate = (data, format) => {
    const { Decompression } = streams();
    if (!Decompression)
        return Promise.reject(new Error('This browser is too old to unpack compressed files.'));
    return pipe(data, new Decompression(format));
};
/** Packs bytes as gzip or zlib ('deflate'). */
export const deflate = (data, format) => {
    const { Compression } = streams();
    if (!Compression)
        return Promise.reject(new Error('This browser is too old to pack compressed files.'));
    return pipe(data, new Compression(format));
};
/** Tells gzip and zlib data apart by the first bytes; null means "not compressed (or unknown)". */
export const sniffCompression = (data) => {
    if (data.length > 2 && data[0] === 0x1f && data[1] === 0x8b)
        return 'gzip';
    if (data.length > 2 && (data[0] & 0x0f) === 8 && ((data[0] << 8) | data[1]) % 31 === 0)
        return 'deflate';
    return null;
};
/** Unpacks gzip or zlib data and returns anything else unchanged. */
export const inflateAuto = (data) => {
    const format = sniffCompression(data);
    return format ? inflate(data, format) : Promise.resolve(data);
};
/** Decodes UTF-8 text, dropping a leading byte order mark. */
export const decodeText = (data) => new TextDecoder('utf-8').decode(data).replace(/^\uFEFF/, '');
