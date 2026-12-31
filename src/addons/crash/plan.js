import { maskAddresses, nameFromJar } from './text.js';
const MAX_REPORTS = 10;
const MAX_JVM_FILES = 5;
/**
 * The crash files of a server, newest first: the newest ten crash reports of the game (crash-reports/*.txt) and
 * the newest five crash files of Java (hs_err_pid*.log in the server folder). Empty files are left out.
 */
export const crashFilesOf = (root, reports) => {
    const newest = (a, b) => b.modifiedAt - a.modifiedAt || (a.name < b.name ? 1 : -1);
    const game = reports
        .filter((file) => file.isFile && file.size > 0 && /\.txt$/i.test(file.name))
        .sort(newest)
        .slice(0, MAX_REPORTS)
        .map((file) => ({
        id: `/crash-reports/${file.name}`,
        kind: 'crash-report',
        name: `crash-reports/${file.name}`,
        size: file.size,
        at: file.modifiedAt,
    }));
    const jvm = root
        .filter((file) => file.isFile && file.size > 0 && /^hs_err_pid\d+\.log$/i.test(file.name))
        .sort(newest)
        .slice(0, MAX_JVM_FILES)
        .map((file) => ({
        id: `/${file.name}`,
        kind: 'jvm-crash',
        name: file.name,
        size: file.size,
        at: file.modifiedAt,
    }));
    return game.concat(jvm).sort((a, b) => b.at - a.at || (a.name < b.name ? 1 : -1));
};
/** Picks latest.log and the packed logs ("2026-12-24-2.log.gz") out of a listing of the logs folder. */
export const logFilesOf = (files) => {
    const latest = files.find((file) => file.isFile && file.name === 'latest.log') || null;
    const earlier = files
        .map((file) => ({ file, parts: /^(\d{4}-\d{2}-\d{2})-(\d{1,6})\.log\.gz$/.exec(file.name) }))
        .filter((item) => item.file.isFile && item.parts)
        .sort((a, b) => {
        if (a.parts[1] !== b.parts[1])
            return a.parts[1] < b.parts[1] ? 1 : -1;
        return Number(b.parts[2]) - Number(a.parts[2]);
    })
        .map((item) => item.file);
    return { latest, earlier };
};
/** The panel hands out files up to 4 MiB as text. A log that is still growing gets some room. */
export const TEXT_LIMIT = 3.5 * 1024 * 1024;
/** Larger logs are fetched from the node as a download, up to this size; beyond it they are left alone. */
export const DOWNLOAD_LIMIT = 48 * 1024 * 1024;
/** How much of the start of a large log is looked at: enough to see how the server started. */
export const HEAD_BYTES = 256 * 1024;
/** How much of the end of a large log is looked at: the crash is there. */
export const TAIL_BYTES = 3 * 1024 * 1024;
/** A packed earlier log is only read when it is this small: one quick download. */
export const EARLIER_LIMIT = 512 * 1024;
/**
 * How to read a log of this size: 'text' through the panel (one request), 'download' from the node (two
 * requests, then only the start and the end are looked at), or 'skip' for an empty or enormous file.
 */
export const readPlanFor = (size) => size <= 0 ? 'skip' : size <= TEXT_LIMIT ? 'text' : size <= DOWNLOAD_LIMIT ? 'download' : 'skip';
/**
 * The end of a large file: the last `maxBytes` bytes, starting on a whole line. Returns the bytes and the line
 * number of their first line, counted from the start of the file.
 */
export const tailOf = (bytes, maxBytes) => {
    if (bytes.length <= maxBytes)
        return { bytes, first: 1 };
    let cut = bytes.length - maxBytes;
    let first = 1;
    for (let at = 0; at < cut; at++)
        if (bytes[at] === 10)
            first++;
    // Move on to the start of the next line, unless the cut already is one.
    if (bytes[cut - 1] !== 10) {
        while (cut < bytes.length && bytes[cut] !== 10)
            cut++;
        cut = Math.min(bytes.length, cut + 1);
        first++;
    }
    return { bytes: bytes.subarray(cut), first };
};
/** The start of a large file: at most `maxBytes` bytes, ending on a whole line. */
export const headOf = (bytes, maxBytes) => {
    if (bytes.length <= maxBytes)
        return bytes;
    let cut = maxBytes;
    while (cut > 0 && bytes[cut - 1] !== 10)
        cut--;
    return bytes.subarray(0, cut || maxBytes);
};
const START_LINE = /Starting minecraft server version|\[bootstrap\] (?:Running Java|Loading )|ModLauncher (?:running|starting)|Loading Minecraft \S+ with (?:Fabric|Quilt) Loader|Loading libraries, please wait|Booting up Velocity|Environment: (?:Environment\[|authHost)/i;
/**
 * True when a log begins with a server start. Logs are also cut at midnight, and such a log begins in the
 * middle of a run; only after a start does the log before it hold the END of the run before.
 */
export const showsFreshStart = (lines) => lines.slice(0, 60).some((line) => START_LINE.test(line));
/** Crash files written up to this long before a run began still count as part of it (a crash, then a restart). */
const RESTART_GAP_MS = 60 * 1000;
/**
 * The moment the runs being looked at began, judged by when the earlier logs were packed: a log is packed when
 * the next one starts. `withEarlier` says the log before latest.log is looked at too. 0 when there is no
 * earlier log to go by, which makes every crash file count.
 */
export const runsSince = (earlier, withEarlier) => {
    const mark = earlier[withEarlier ? 1 : 0];
    return mark ? mark.modifiedAt - RESTART_GAP_MS : 0;
};
/** The crash files written since `since` (see runsSince): the ones that belong to the runs being looked at. */
export const crashFilesSince = (files, since) => files.filter((file) => file.at >= since);
/**
 * The crash files worth reading when the page opens, two at most: those that may belong to the current runs
 * (even if the log before latest.log turns out to be needed), or else the newest one, which is what the page
 * shows when the logs are clean.
 */
export const crashFilesToRead = (files, earlier) => {
    const recent = crashFilesSince(files, runsSince(earlier, true)).slice(0, 2);
    return recent.length ? recent : files.slice(0, 1);
};
/**
 * What the page shows first. The latest log and the console when they explain a crash or are known to hold one
 * (`crashed`: the daemon reported it, or a crash file was written during these runs); otherwise the newest
 * crash file that is not part of them; otherwise the latest log again (and then there is simply nothing
 * wrong). Returns 'live' or the id of a crash file.
 */
export const chooseCase = (live, crashed, standalone) => live.some((item) => item.fatal) || crashed || !standalone.length ? 'live' : standalone[0].id;
/**
 * When the crash happened, as well as it can be told: when the daemon reported it (`reportedAt`), else when
 * the newest crash file among the sources was written, else when the finished log that holds the cause was
 * last written. A log that is still being written says nothing about the time. Null when it cannot be told.
 */
export const crashTimeOf = (cause, sources, reportedAt) => {
    if (reportedAt !== null)
        return reportedAt;
    const newest = (list) => list.reduce((best, item) => (item.at !== null && (best === null || item.at > best) ? item.at : best), null);
    const files = newest(sources.filter((source) => source.kind === 'crash-report' || source.kind === 'jvm-crash'));
    if (files !== null || !cause)
        return files;
    const named = cause.evidence.map((excerpt) => excerpt.source);
    return newest(sources.filter((source) => source.kind === 'log' && source.finished && named.includes(source.name)));
};
/**
 * Sums up the diagnoses of one case. `crashed` says the case is known to be a crash: it is a crash file, or
 * the daemon reported that the process died.
 */
export const verdictOf = (diagnoses, crashed) => {
    const cause = diagnoses.find((item) => item.fatal);
    if (cause)
        return { kind: 'cause', diagnosis: cause };
    if (crashed)
        return { kind: 'unknown' };
    return diagnoses.length ? { kind: 'problems', count: diagnoses.length } : { kind: 'clear' };
};
/** What an exit code of the server process means, in a few words; '' for codes that say nothing special. */
export const exitCodeMeaning = (code) => {
    if (code === 137)
        return 'killed at once from outside, usually for using too much memory';
    if (code === 143 || code === 130)
        return 'asked to stop from outside';
    if (code === 139 || code === 134)
        return 'Java itself crashed';
    if (code === 1)
        return 'the server stopped with an error';
    if (code === 0)
        return 'the server stopped by itself without reporting an error';
    return '';
};
const SURE_WORD = { certain: 'certain', likely: 'likely', possible: 'a guess' };
const excerptText = (excerpt, maxLines) => {
    const hits = excerpt.lines.filter((line) => line.hit);
    const shown = (hits.length ? hits : excerpt.lines.filter((line) => line.text.trim())).slice(0, maxLines);
    return shown.map((line) => `    ${excerpt.source}${excerpt.numbered ? `:${line.n}` : ''}  ${line.text.trim().slice(0, 300)}`);
};
/**
 * A short plain-text summary for a support ticket: the verdict, every finding with the lines that prove it,
 * and the loose error lines when nothing explains the crash. IPv4 addresses are hidden. Never longer than
 * about 6000 characters.
 */
export const buildReport = (input) => {
    const out = ['Crash Doctor report', `Server: ${input.server} (${input.status.toLowerCase()})`];
    out.push(`Looked at: ${input.subject}${input.sources.length ? ` (${input.sources.join(', ')})` : ''}`);
    if (input.crashedAt)
        out.push(`Last crash: ${input.crashedAt}`);
    if (input.signals.crashed) {
        const meaning = exitCodeMeaning(input.signals.exitCode);
        out.push(`The node reported a crash${input.signals.exitCode === null ? '' : `, exit code ${input.signals.exitCode}`}` + `${meaning ? ` (${meaning})` : ''}${input.signals.outOfMemory ? ', out of memory' : ''}.`);
    }
    const verdict = input.verdict;
    out.push(verdict.kind === 'cause'
        ? `Most likely cause: ${verdict.diagnosis.title}`
        : verdict.kind === 'unknown'
            ? 'Most likely cause: not found. No rule matched this crash.'
            : verdict.kind === 'problems'
                ? `No crash found. ${verdict.count === 1 ? '1 problem' : `${verdict.count} problems`} in the log.`
                : 'No crash found.');
    input.diagnoses.slice(0, 8).forEach((item, index) => {
        out.push('', `${index + 1}. ${item.title} (${SURE_WORD[item.confidence]}${item.fatal ? ', stops the server' : ''})`);
        out.push(`   ${item.explanation}`);
        if (item.culprit) {
            out.push(`   Points to: ${item.culprit.kind} ${item.culprit.name}${item.culprit.version ? ` ${item.culprit.version}` : ''}` + `${item.culprit.file ? ` (${item.culprit.file})` : ''}`);
        }
        item.evidence.slice(0, 2).forEach((excerpt) => out.push(...excerptText(excerpt, 4)));
    });
    if (input.diagnoses.length > 8)
        out.push('', `(${input.diagnoses.length - 8} more findings are not listed.)`);
    if (verdict.kind !== 'cause' && input.loose.length) {
        out.push('', 'Last error lines:');
        input.loose
            .slice(0, 3)
            .forEach((excerpt) => out.push(...excerptText({ ...excerpt, lines: excerpt.lines.map((line) => ({ ...line, hit: false })) }, 8)));
    }
    const text = maskAddresses(out.join('\n'));
    return text.length > 6000 ? `${text.slice(0, 6000)}\n(cut)` : text;
};
const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Whether a jar's file name stands for the plugin: the same name, or the name followed by a platform or version. */
const jarIsPlugin = (file, plugin) => {
    const base = file.replace(/\.jar(\.disabled)?$/i, '');
    if (plain(nameFromJar(file)) === plain(plugin) || plain(base) === plain(plugin))
        return true;
    if (base.toLowerCase().slice(0, plugin.length) !== plugin.toLowerCase())
        return false;
    return /^[-_ .]?(bukkit|spigot|paper|folia|plugin|mc|v?\d)/i.test(base.slice(plugin.length));
};
/**
 * Finds the jar of a plugin among the names in the plugins folder. `hint` is the file name a log gave, when it
 * gave one; it wins when the file is there. Otherwise the jar is matched by name, and only a single match
 * counts: with two candidates nothing is picked, so the wrong plugin is never switched off.
 */
export const findPluginJar = (plugin, hint, names) => {
    if (hint) {
        if (names.includes(hint))
            return { state: 'on', file: hint };
        if (names.includes(`${hint}.disabled`))
            return { state: 'off', file: `${hint}.disabled` };
    }
    if (!plain(plugin))
        return { state: 'unknown', file: null };
    const on = names.filter((name) => /\.jar$/i.test(name) && jarIsPlugin(name, plugin));
    if (on.length === 1)
        return { state: 'on', file: on[0] };
    if (on.length > 1)
        return { state: 'unknown', file: null };
    const off = names.filter((name) => /\.jar\.disabled$/i.test(name) && jarIsPlugin(name, plugin));
    return off.length === 1 ? { state: 'off', file: off[0] } : { state: 'unknown', file: null };
};
