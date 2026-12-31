// Reads and changes one "key: value" line of a YAML file by looking at the lines themselves.
// The file is never parsed into data and written out again: that would drop every comment and
// reorder or reformat what the owner wrote. Only block-style mappings with plain values are
// understood, which is how Bukkit, Spigot, Paper, Pufferfish and Purpur write their files.
// Anything else (flow style, anchors, quoted or multi-line values, a key that appears twice)
// is answered with "not found", so the caller falls back to the editor.
// A plain value may not begin with one of these: they start quotes, anchors, tags, flow collections and
// block scalars.
const NOT_PLAIN = /^["'&*!|>{}[\]%@`,]/;
const readValue = (line, from) => {
    let start = from;
    while (start < line.length && line[start] === ' ')
        start++;
    const rest = line.slice(start).replace(/\s+$/, '');
    if (!rest || rest[0] === '#')
        return null;
    if (NOT_PLAIN.test(rest) || /^[-?:](\s|$)/.test(rest))
        return 'complex';
    // A comment starts at a "#" that follows a space.
    const comment = rest.search(/\s#/);
    const text = (comment === -1 ? rest : rest.slice(0, comment)).replace(/\s+$/, '');
    // "a: b: c" is not a plain value.
    if (!text || /:(\s|$)/.test(text))
        return 'complex';
    return { text, start, end: start + text.length };
};
const readLine = (raw) => {
    const line = raw.replace(/\r$/, '');
    const indent = line.length - line.replace(/^ +/, '').length;
    const body = line.slice(indent);
    if (!body.trim() || body[0] === '#')
        return { kind: 'blank' };
    if (indent === 0 && /^(---|\.\.\.)(\s|$)/.test(body))
        return { kind: 'marker' };
    // Tabs are not allowed as indentation, and "- " starts a list entry, not a key of this block.
    if (body[0] === '\t' || /^[-?](\s|$)/.test(body) || NOT_PLAIN.test(body)) {
        // A quoted key is fine as long as it has nothing to escape.
        const quoted = /^(["'])([^"'\\]*)\1\s*:(\s|$)/.exec(body);
        if (!quoted)
            return { kind: 'other', indent };
        const after = indent + quoted[0].length - quoted[3].length;
        return { kind: 'key', indent, key: quoted[2], value: readValue(line, after) };
    }
    const colon = body.search(/:(\s|$)/);
    if (colon <= 0)
        return { kind: 'other', indent };
    const key = body.slice(0, colon).replace(/\s+$/, '');
    if (!key || /\s#/.test(key))
        return { kind: 'other', indent };
    return { kind: 'key', indent, key, value: readValue(line, indent + colon + 1) };
};
/**
 * Finds the plain value at a path of nested keys, e.g. ['world-settings', 'default', 'mob-spawn-range'].
 * Returns null when the key is not there, when it holds a block or anything but a plain value, or when the
 * path matches more than one line (then it is not safe to say which one the server uses).
 */
export const findYamlScalar = (text, path) => {
    if (!path.length)
        return null;
    const lines = text.split('\n');
    // How many leading parts of the path are matched by a block that is still open.
    let depth = 0;
    // Indent of the key line that opened each matched block, and the indent its entries are written at.
    const opened = [];
    const entries = [null];
    // How often each part of the path was matched: more than once anywhere means a duplicate key.
    const matches = path.map(() => 0);
    let found = null;
    let content = false;
    for (let index = 0; index < lines.length; index++) {
        const line = readLine(lines[index]);
        if (line.kind === 'blank')
            continue;
        if (line.kind === 'marker') {
            // A second document in the same file: servers read only the first.
            if (content)
                break;
            continue;
        }
        content = true;
        while (depth > 0 && line.indent <= opened[depth - 1]) {
            depth--;
            entries.length = depth + 1;
        }
        if (entries[depth] === null)
            entries[depth] = line.indent;
        // Deeper than the entries of the open block: part of some other entry.
        if (line.indent !== entries[depth])
            continue;
        if (line.kind !== 'key' || line.key !== path[depth])
            continue;
        matches[depth]++;
        if (depth === path.length - 1) {
            found =
                line.value && line.value !== 'complex'
                    ? { line: index, value: line.value.text, start: line.value.start, end: line.value.end }
                    : null;
        }
        else if (line.value === null) {
            opened[depth] = line.indent;
            depth++;
            entries[depth] = null;
        }
    }
    return matches.every((count) => count === 1) ? found : null;
};
// Only values that need no quoting are written: numbers, true/false and plain words such as "default".
const SAFE_VALUE = /^-?[A-Za-z0-9][A-Za-z0-9_.-]*$/;
/**
 * Changes the value at a path and returns the new text of the file. Exactly one line differs from the
 * input: the key, its indentation, a comment after the value and every other line stay as they were.
 * Returns null when the line cannot be found safely (see findYamlScalar) or the value would need quoting;
 * nothing is ever added to the file.
 */
export const setYamlScalar = (text, path, value) => {
    if (!SAFE_VALUE.test(value))
        return null;
    const hit = findYamlScalar(text, path);
    if (!hit)
        return null;
    const lines = text.split('\n');
    lines[hit.line] = lines[hit.line].slice(0, hit.start) + value + lines[hit.line].slice(hit.end);
    const next = lines.join('\n');
    // Read it back: the edit only counts when the same line now holds the new value.
    const check = findYamlScalar(next, path);
    return check && check.line === hit.line && check.value === value ? next : null;
};
