// Minecraft formatted text ("§a", "§l", "§x§r§r§g§g§b§b") as coloured spans, for MOTD previews.
/** The sixteen classic chat colours by code. */
export const CHAT_COLORS = {
    '0': { name: 'Black', hex: '#000000' },
    '1': { name: 'Dark blue', hex: '#0000aa' },
    '2': { name: 'Dark green', hex: '#00aa00' },
    '3': { name: 'Dark aqua', hex: '#00aaaa' },
    '4': { name: 'Dark red', hex: '#aa0000' },
    '5': { name: 'Dark purple', hex: '#aa00aa' },
    '6': { name: 'Gold', hex: '#ffaa00' },
    '7': { name: 'Gray', hex: '#aaaaaa' },
    '8': { name: 'Dark gray', hex: '#555555' },
    '9': { name: 'Blue', hex: '#5555ff' },
    a: { name: 'Green', hex: '#55ff55' },
    b: { name: 'Aqua', hex: '#55ffff' },
    c: { name: 'Red', hex: '#ff5555' },
    d: { name: 'Light purple', hex: '#ff55ff' },
    e: { name: 'Yellow', hex: '#ffff55' },
    f: { name: 'White', hex: '#ffffff' },
};
/** Style codes: bold, italic, underline, strikethrough, obfuscated, reset. */
export const STYLE_CODES = {
    l: 'Bold',
    o: 'Italic',
    n: 'Underline',
    m: 'Strikethrough',
    k: 'Obfuscated',
    r: 'Reset',
};
const plain = () => ({
    color: null,
    bold: false,
    italic: false,
    underlined: false,
    strikethrough: false,
    obfuscated: false,
});
/**
 * Splits formatted text into lines of spans. Accepts "§" and the "&" some plugins use when `ampersand`
 * is true. A colour code resets the styles before it, as in the game.
 */
export const parseFormatted = (input, ampersand = false) => {
    const marker = ampersand ? /[\u00a7&]/ : /\u00a7/;
    const lines = [];
    for (const lineText of input.split(/\r?\n|\\n/)) {
        const spans = [];
        let style = plain();
        let buffer = '';
        const flush = () => {
            if (buffer)
                spans.push({ text: buffer, ...style });
            buffer = '';
        };
        for (let i = 0; i < lineText.length; i++) {
            const code = lineText.charAt(i + 1).toLowerCase();
            if (!marker.test(lineText.charAt(i)) || !code) {
                buffer += lineText.charAt(i);
                continue;
            }
            if (code === 'x') {
                // §x§R§R§G§G§B§B
                const hex = lineText.substr(i + 2, 12).replace(/[\u00a7&]/g, '');
                if (/^[0-9a-f]{6}$/i.test(hex) && lineText.substr(i + 2, 12).length === 12) {
                    flush();
                    style = { ...plain(), color: `#${hex.toLowerCase()}` };
                    i += 13;
                    continue;
                }
            }
            if (CHAT_COLORS[code]) {
                flush();
                style = { ...plain(), color: CHAT_COLORS[code].hex };
                i++;
            }
            else if (STYLE_CODES[code]) {
                flush();
                if (code === 'r')
                    style = plain();
                else if (code === 'l')
                    style = { ...style, bold: true };
                else if (code === 'o')
                    style = { ...style, italic: true };
                else if (code === 'n')
                    style = { ...style, underlined: true };
                else if (code === 'm')
                    style = { ...style, strikethrough: true };
                else
                    style = { ...style, obfuscated: true };
                i++;
            }
            else {
                buffer += lineText.charAt(i);
            }
        }
        flush();
        lines.push(spans);
    }
    return lines;
};
/** The text with every formatting code removed. */
export const stripFormatting = (input) => input.replace(/\u00a7[0-9a-fk-orx]/gi, '');
/** Turns the "\u00A7" escapes of a .properties file into real characters, and back. */
export const unescapeUnicode = (input) => input.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
export const escapeUnicode = (input) => input.replace(/[^\x20-\x7e\n]/g, (char) => `\\u${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
