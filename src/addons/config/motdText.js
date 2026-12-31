// Text logic of the MOTD editor: the two lines, inserting "§" codes, and how wide a line is in the game.
/** Width the game gives the message in the server list, in font pixels. Longer lines wrap, and line 3 is cut. */
export const LINE_WIDTH = 271;
/** Splits a message into its two editable lines and whatever follows them (which the game never shows). */
export const splitMotd = (motd) => {
    const [first = '', second = '', ...rest] = motd.split('\n');
    return { first, second, rest };
};
/** Puts the lines back together, without a line break when the second line is empty. */
export const joinMotd = (first, second, rest = []) => {
    const lines = [first, second, ...rest];
    while (lines.length > 1 && !lines[lines.length - 1])
        lines.pop();
    return lines.join('\n');
};
/** The codes in effect at a position of a line, shortest form: at most one colour, then the styles after it. */
export const activeCodes = (line, position) => {
    let colour = '';
    let styles = '';
    for (let i = 0; i + 1 < line.length && i + 1 < position; i++) {
        if (line.charAt(i) !== '\u00a7')
            continue;
        const code = line.charAt(i + 1).toLowerCase();
        if (/[0-9a-f]/.test(code)) {
            colour = `\u00a7${code}`;
            styles = '';
        }
        else if (code === 'r') {
            colour = '';
            styles = '';
        }
        else if (/[k-o]/.test(code) && !styles.includes(code)) {
            styles += `\u00a7${code}`;
        }
        i++;
    }
    return colour + styles;
};
/**
 * Puts a formatting code at the cursor, or around the selection: the text after the selection keeps the look it
 * had. Returns the new line and where the cursor or selection should be afterwards.
 */
export const insertCode = (line, from, to, code) => {
    const mark = `\u00a7${code}`;
    if (from === to)
        return { text: line.slice(0, from) + mark + line.slice(from), from: from + 2, to: from + 2 };
    // A colour switches styles off, so the ones in use are repeated after it.
    const styles = /[0-9a-f]/.test(code) ? (activeCodes(line, from).match(/\u00a7[k-o]/g) || []).join('') : '';
    const open = mark + styles;
    const back = to < line.length ? `\u00a7r${activeCodes(line, to)}` : '';
    const selected = line.slice(from, to);
    return {
        text: line.slice(0, from) + open + selected + back + line.slice(to),
        from: from + open.length,
        to: from + open.length + selected.length,
    };
};
const NARROW = {};
const widths = [
    [2, "!',.:;i|"],
    [3, '`l'],
    [4, ' I[]t"()*{}'],
    [5, '<>fk'],
    [7, '@~'],
];
widths.forEach(([width, chars]) => chars.split('').forEach((char) => (NARROW[char] = width)));
/** Approximate width of a line in the game's default font, codes excluded. Bold letters are one pixel wider. */
export const lineWidth = (line) => {
    let width = 0;
    let bold = false;
    const chars = Array.from(line);
    for (let i = 0; i < chars.length; i++) {
        if (chars[i] === '\u00a7' && i + 1 < chars.length) {
            const code = chars[++i].toLowerCase();
            if (code === 'l')
                bold = true;
            else if (/[0-9a-fr]/.test(code))
                bold = false;
            continue;
        }
        const wide = (chars[i].codePointAt(0) || 0) > 0x2e80;
        width += (NARROW[chars[i]] || (wide ? 9 : 6)) + (bold ? 1 : 0);
    }
    return width;
};
/** Replaces the spaces before the text so that it sits in the middle of the server list row. */
export const centreLine = (line) => {
    const text = line.trim();
    if (!text)
        return '';
    const spaces = Math.max(0, Math.floor((LINE_WIDTH - lineWidth(text)) / 2 / 4));
    return ' '.repeat(spaces) + text;
};
/** True when the text uses "&a" style codes, which plugins understand but the server list does not. */
export const hasAmpersandCodes = (text) => /&[0-9a-fk-or]/i.test(text);
/** Turns "&a" style codes into the real ones. */
export const convertAmpersands = (text) => text.replace(/&([0-9a-fk-or])/gi, '\u00a7$1');
