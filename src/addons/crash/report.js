// Readers for the two kinds of crash file: the game's own crash report (crash-reports/*.txt) and the
// file Java writes when Java itself breaks down (hs_err_pid*.log). Plain text in, plain data out.
/** True when the text looks like a Minecraft crash report. */
export const isCrashReport = (lines) => {
    const head = lines.slice(0, 12);
    return (head.some((line) => /-{2,} Minecraft Crash Report -{2,}/.test(line)) ||
        (head.some((line) => /^Time: /.test(line)) && head.some((line) => /^Description: /.test(line))));
};
/**
 * Reads a Minecraft crash report. Never fails: whatever is not there is null or empty, so a cut-off or
 * hand-edited file still gives what it has. Only the first 4000 lines are read; the facts are at the top.
 */
export const parseCrashReport = (lines) => {
    const report = {
        time: null,
        description: null,
        descriptionLine: -1,
        exception: null,
        exceptionLine: -1,
        sections: [],
    };
    let section = null;
    const count = Math.min(lines.length, 4000);
    for (let index = 0; index < count; index++) {
        const line = lines[index];
        const head = /^-- (.+?) --\s*$/.exec(line);
        if (head) {
            section = { name: head[1], line: index, details: {}, detailLines: {} };
            report.sections.push(section);
            continue;
        }
        if (!section) {
            const time = /^Time: (.+)$/.exec(line);
            if (time && report.time === null)
                report.time = time[1].trim();
            const description = /^Description: (.+)$/.exec(line);
            if (description && report.description === null) {
                report.description = description[1].trim();
                report.descriptionLine = index;
            }
            else if (report.description !== null && report.exception === null && line.trim() && !/^\s/.test(line)) {
                report.exception = line.trim();
                report.exceptionLine = index;
            }
            continue;
        }
        // Details are indented once; deeper lines continue the value above and are skipped.
        const detail = /^(?:\t| {1,4})([^\s:][^:]{0,60}): ?(.*)$/.exec(line);
        if (detail && !(detail[1] in section.details)) {
            section.details[detail[1].trim()] = detail[2].trim();
            section.detailLines[detail[1].trim()] = index;
        }
    }
    return report;
};
/** The section whose name matches, or null. */
export const sectionOf = (report, name) => report.sections.find((section) => name.test(section.name)) || null;
/**
 * Reads a position out of a crash report value: "World: (-124,64,456), Section: ..." or "-123.50, 64.00, 456.50".
 * The result is the block the position is in. Null when the value holds no position.
 */
export const readPosition = (value) => {
    if (!value)
        return null;
    const world = /World: \((-?\d+), ?(-?\d+), ?(-?\d+)\)/.exec(value);
    const plain = world || /^\s*(-?\d+(?:\.\d+)?), ?(-?\d+(?:\.\d+)?), ?(-?\d+(?:\.\d+)?)/.exec(value);
    if (!plain)
        return null;
    const [x, y, z] = [plain[1], plain[2], plain[3]].map((part) => Math.floor(Number(part)));
    return [x, y, z].every((part) => isFinite(part) && Math.abs(part) < 4e7) ? { x, y, z } : null;
};
/** The chunk a block is in and the region file that holds it ("r.-1.0.mca"). */
export const regionOf = (x, z) => {
    const chunkX = Math.floor(x / 16);
    const chunkZ = Math.floor(z / 16);
    return { chunkX, chunkZ, file: `r.${Math.floor(chunkX / 32)}.${Math.floor(chunkZ / 32)}.mca` };
};
/**
 * A dimension id in words, with the folder (inside the world folder) its region files are in.
 * Unknown ids are returned as they are, with the folder custom dimensions use.
 */
export const describeDimension = (id) => {
    const clean = id.trim().toLowerCase();
    if (/(^|:)overworld$/.test(clean) || clean === '0')
        return { name: 'the Overworld', folder: 'region' };
    if (/(^|:)the_nether$/.test(clean) || clean === '-1')
        return { name: 'the Nether', folder: 'DIM-1/region' };
    if (/(^|:)the_end$/.test(clean) || clean === '1')
        return { name: 'the End', folder: 'DIM1/region' };
    const parts = /^([a-z0-9_.-]+):([a-z0-9_./-]+)$/.exec(clean);
    return { name: id.trim(), folder: parts ? `dimensions/${parts[1]}/${parts[2]}/region` : 'region' };
};
/** True when the text looks like a Java crash file (hs_err_pid*.log). */
export const isJvmCrash = (lines) => lines
    .slice(0, 12)
    .some((line) => /^# (A fatal error has been detected by|There is insufficient memory for) the Java Runtime/.test(line));
/** Reads the header of a Java crash file. Never fails; only the first 80 lines are read. */
export const parseJvmCrash = (lines) => {
    const crash = {
        signal: null,
        signalLine: -1,
        frame: null,
        frameLine: -1,
        library: null,
        outOfMemory: false,
        memoryLine: -1,
    };
    const count = Math.min(lines.length, 80);
    for (let index = 0; index < count; index++) {
        const line = lines[index];
        if (/insufficient memory for the Java Runtime Environment/.test(line)) {
            crash.outOfMemory = true;
            crash.memoryLine = index;
        }
        const signal = /^#\s+(SIG[A-Z]+|EXCEPTION_[A-Z_]+|Internal Error|Out of Memory Error)\b/.exec(line);
        if (signal && crash.signal === null) {
            crash.signal = signal[1];
            crash.signalLine = index;
        }
        if (/^# Problematic frame:/.test(line) && index + 1 < count && crash.frame === null) {
            crash.frame = lines[index + 1].replace(/^#\s*/, '').trim() || null;
            crash.frameLine = index + 1;
            const library = /\[([^\]+]+)\+0x/.exec(lines[index + 1]);
            crash.library = library ? library[1] : null;
        }
    }
    return crash;
};
