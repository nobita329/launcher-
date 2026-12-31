// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;
const SECTION = /\u00a7[0-9a-fk-orx]/gi;
/** Removes ANSI escape sequences, Minecraft "§" codes and carriage returns from one line. */
export const cleanLine = (line) => line.replace(ANSI, '').replace(SECTION, '').replace(/\r/g, '');
/** Lines longer than this are cut before the rules see them, so one huge line cannot slow them down. */
export const MAX_LINE = 2000;
/**
 * Splits file text into clean lines. A trailing empty line is dropped, a byte order mark is removed and every
 * line is cut to MAX_LINE characters. At most `maxLines` lines are kept: the last ones by default, since a crash
 * is at the end of a log; `keep: 'start'` keeps the first ones, for crash files, whose facts are at the top.
 * Returns the lines and the line number of the first one kept.
 */
export const splitLines = (text, maxLines = 60000, keep = 'end') => {
    const all = text.replace(/^\uFEFF/, '').split('\n');
    if (all.length && all[all.length - 1].trim() === '')
        all.pop();
    const skipped = keep === 'end' ? Math.max(0, all.length - maxLines) : 0;
    const kept = all.slice(skipped, skipped + maxLines);
    return {
        lines: kept.map((line) => {
            const clean = cleanLine(line);
            return clean.length > MAX_LINE ? clean.slice(0, MAX_LINE) : clean;
        }),
        first: skipped + 1,
    };
};
// "[12:00:01] [Server thread/INFO]: text", also with a date before the time and a logger name after the level
// (Forge: "[25Dec2026 12:00:01.123] [main/ERROR] [net.minecraftforge.fml/LOADING]: text").
const FILE_PREFIX = /^\[(?:[^\]\s]+ )?(\d{2}:\d{2}:\d{2})(?:\.\d+)?\] \[([^\]]*)\/([A-Z]+)\](?: \[[^\]]*\])?:? ?(.*)$/;
// "[12:00:01 INFO]: text", the console of Paper and its relatives.
const CONSOLE_PREFIX = /^\[(\d{2}:\d{2}:\d{2}) ([A-Z]+)\]:? ?(.*)$/;
/** Splits a line of a log file or of the console into time, level, thread and message. Never fails. */
export const parseLogLine = (line) => {
    const file = FILE_PREFIX.exec(line);
    if (file)
        return { time: file[1], level: file[3], thread: file[2], message: file[4] };
    const console = CONSOLE_PREFIX.exec(line);
    if (console)
        return { time: console[1], level: console[2], thread: null, message: console[3] };
    return { time: null, level: null, thread: null, message: line };
};
/**
 * The lines of the console without the repeats. The node sends its recent lines again whenever a page asks for
 * them, so the same entry (same time, same text) can be in the list many times; it is kept once, with the stack
 * trace lines under it. Lines of the daemon ("[Pterodactyl Daemon]: Exit code: 137") are never sent twice and
 * are always kept: two crashes print the same words.
 */
export const uniqueConsoleLines = (lines) => {
    const seen = new Set();
    const out = [];
    let dropping = false;
    lines.forEach((line) => {
        if (/^\[[^\]]{0,40}Daemon\]:/.test(line)) {
            dropping = false;
            out.push(line);
        }
        else if (/^\[(?:[^\]\s]+ )?\d{2}:\d{2}:\d{2}/.test(line)) {
            dropping = seen.has(line);
            seen.add(line);
            if (!dropping)
                out.push(line);
        }
        else if (!dropping) {
            out.push(line);
        }
    });
    return out;
};
/** True when the line starts a new log entry (it has a time prefix); false for the lines of a stack trace. */
export const startsEntry = (line) => /^\[(?:[^\]\s]+ )?\d{2}:\d{2}:\d{2}/.test(line);
/**
 * The index after the last line that still belongs to the entry at `index`: the lines of its stack trace.
 * In a file without time prefixes (a crash report) the entry ends at the first empty line. Looks at most
 * `limit` lines ahead.
 */
export const entryEnd = (lines, index, limit = 80) => {
    let end = index + 1;
    const last = Math.min(lines.length, index + 1 + limit);
    while (end < last && !startsEntry(lines[end]) && lines[end].trim() !== '')
        end++;
    return end;
};
const SHOWN_LINE = 400;
const shorten = (text) => (text.length > SHOWN_LINE ? `${text.slice(0, SHOWN_LINE)}…` : text);
/**
 * Builds excerpts of a source around the lines a rule matched. Each hit is shown with `before` lines of lead-in
 * and up to `after` lines of what follows in the same entry (its stack trace); windows that touch, or have at
 * most two lines between them, are joined.
 * At most `max` excerpts come back, the earliest hits first, since the first error is usually the cause.
 */
export const excerptsOf = (source, hits, options = {}) => {
    const { before = 1, after = 5, max = 3 } = options;
    const marked = new Set(hits.filter((hit) => hit >= 0 && hit < source.lines.length));
    const windows = [];
    Array.from(marked)
        .sort((a, b) => a - b)
        .forEach((hit) => {
        const start = Math.max(0, hit - before);
        const end = Math.min(entryEnd(source.lines, hit, after), hit + 1 + after);
        const last = windows[windows.length - 1];
        // Two hits with a line or two between them read better as one piece.
        if (last && start <= last[1] + 2)
            last[1] = Math.max(last[1], end);
        else
            windows.push([start, end]);
    });
    return windows.slice(0, max).map(([start, end]) => {
        const lines = [];
        // A window of joined hits can grow long; forty lines are plenty to read.
        for (let index = start; index < Math.min(end, start + 40); index++) {
            lines.push({ n: source.first + index, text: shorten(source.lines[index]), hit: marked.has(index) });
        }
        return { source: source.name, path: source.path, numbered: source.kind !== 'console', lines };
    });
};
/**
 * The Java version a class file version belongs to: 52 is Java 8, 61 is Java 17, 65 is Java 21.
 * Null for numbers that are not a class file version.
 */
export const javaForClassVersion = (major) => Number.isInteger(major) && major >= 45 && major <= 120 ? major - 44 : null;
/**
 * Turns a path as a log prints it into a path inside the server folder, starting with "/". Understands
 * "./world/level.dat", "plugins\\X\\config.yml", "/home/container/spigot.yml" and plain names. Null when
 * the path points outside the server folder or makes no sense.
 */
export const toServerPath = (raw) => {
    let path = raw
        .trim()
        .replace(/\\/g, '/')
        .replace(/^file:/, '');
    if (/^[A-Za-z]:\//.test(path))
        return null;
    if (path.startsWith('/')) {
        if (!path.startsWith('/home/container/'))
            return null;
        path = path.slice('/home/container/'.length);
    }
    const parts = path.split('/').filter((part) => part !== '' && part !== '.');
    if (!parts.length || parts.some((part) => part === '..'))
        return null;
    return `/${parts.join('/')}`;
};
/** "Essentials-2.21.0.jar" becomes "Essentials": the file name without ".jar" and without a version at the end. */
export const nameFromJar = (file) => {
    const base = file.replace(/^.*[\\/]/, '').replace(/\.jar(\.disabled)?$/i, '');
    const name = base.replace(/[-_ ]+v?\d[\w.+-]*$/i, '').replace(/[-_ ]+(bukkit|spigot|paper|folia)$/i, '');
    return name || base;
};
// Jar files that are part of the server or of Java, never a plugin or mod to blame.
const NOT_TO_BLAME = /^(paper|purpur|spigot|craftbukkit|folia|pufferfish|bukkit|server|minecraft|patched|forge|fmlcore|fmlloader|javafmllanguage|neoforge|fabric-loader|quilt-loader|mojang|bundler|authlib|brigadier|datafixerupper|netty|guava|gson|log4j|slf4j|adventure|snakeyaml|commons|fastutil|jline|asm|caffeine|jopt|examination|kyori|bungeecord|velocity|mixin|sponge-mixin|modlauncher|eventbus|bootstraplauncher|securejarhandler|client|javax|jakarta|annotations|icu4j|httpc|oshi|jna|lwjgl)([-_. ]|$)/i;
const culpritFromJar = (file) => NOT_TO_BLAME.test(file) ? null : { kind: 'plugin', name: nameFromJar(file), version: null, file };
/**
 * Looks for the plugin or mod a stack trace line belongs to. Understands the jar name Bukkit servers print after
 * a frame ("~[Shop-1.2.jar:?]"), the jar prefix newer Paper prints ("Shop-1.2.jar//com.shop.Main"), Forge's
 * "TRANSFORMER/modid@version/" and the mod id inside the name of a mixin handler ("handler$abc000$modid$tick").
 * Null when the line names nothing but the game and Java.
 */
export const blameLine = (line) => {
    const prefixed = /(?:^|[\s/])([\w.+@-]+?\.jar)\/\/?[A-Za-z_]/.exec(line);
    if (prefixed) {
        const found = culpritFromJar(prefixed[1].trim());
        if (found)
            return found;
    }
    const bracket = /~?\[([^\]/:]+?\.jar)(?::[^\]]*)?\]/.exec(line);
    if (bracket) {
        const found = culpritFromJar(bracket[1].trim());
        if (found)
            return found;
    }
    const forge = /TRANSFORMER\/([a-z0-9_.-]+)@([^/\s]+)\//.exec(line);
    if (forge && !/^(minecraft|forge|neoforge|fml)$/.test(forge[1])) {
        return { kind: 'mod', name: forge[1], version: forge[2], file: null };
    }
    const mixin = /\$[a-z]{3}\d{3}\$([a-z0-9_-]+)\$/.exec(line);
    if (mixin && !/^(minecraft|forge|neoforge|fabric|mixinextras)$/.test(mixin[1])) {
        return { kind: 'mod', name: mixin[1], version: null, file: null };
    }
    return null;
};
/**
 * The plugin or mod the stack trace after line `index` points to: the first frame that names one, which is the
 * frame closest to the error. Looks at the lines of the same entry only, at most `limit` of them. Null when
 * the trace names none.
 */
export const blameTrace = (lines, index, limit = 80) => {
    const end = entryEnd(lines, index, limit);
    for (let at = index; at < end; at++) {
        const found = blameLine(lines[at]);
        if (found)
            return found;
    }
    return null;
};
/**
 * Hides IPv4 addresses ("203.0.113.7" becomes "x.x.x.x") so a report can be pasted into a support ticket.
 * Loopback (127.x) and 0.0.0.0 stay, since they matter for port problems and give nothing away. Version numbers
 * with four parts are left alone when they follow a letter, a dash or a dot ("v1.2.3.4", "paper-1.2.3.4").
 */
export const maskAddresses = (text) => text.replace(/(^|[^\w.-])((?:\d{1,3}\.){3}\d{1,3})(?![\w-]|\.\d)/g, (whole, lead, address) => {
    const parts = address.split('.').map(Number);
    if (parts.some((part) => part > 255))
        return whole;
    if (parts[0] === 127 || parts.every((part) => part === 0))
        return whole;
    return `${lead}x.x.x.x`;
});
/** The first line of the stack trace that follows `index`, as short text for an explanation; '' when there is none. */
export const errorAfter = (lines, index) => {
    const end = entryEnd(lines, index, 12);
    for (let at = index + 1; at < end; at++) {
        const text = lines[at].trim();
        if (text && !/^at\s|^\.\.\. \d+ more/.test(text))
            return text.length > 220 ? `${text.slice(0, 220)}…` : text;
    }
    return '';
};
