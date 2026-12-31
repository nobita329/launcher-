// Finds the server's own overload warnings in a log file:
//   [13:02:41] [Server thread/WARN]: Can't keep up! Is the server overloaded? Running 5000ms or 100 ticks behind
// The game prints one when it is more than two seconds behind, at most every 15 seconds, and then skips the
// ticks it missed. So each warning is a moment players felt, and the time it names is time the game lost.
//
// A log can be tens of megabytes, so the text is searched for the warning itself and only the lines that
// hold one are looked at; the file is never split into lines.
/** No more warnings than this are kept from one log (a day holds 5760 at the very most). */
export const MAX_EVENTS = 6000;
const NEEDLE = "Can't keep up!";
const DAY = 86400;
// What may stand before the message: "[13:02:41] [Server thread/WARN]: " as the log file has it, with the date
// and class name some modded servers add, or "[13:02:41 WARN]: " as the console prints it. Anything else
// (a player typing the sentence in chat) is not a warning of the server.
const PREFIX = /^\[(?:\d{1,2}[A-Za-z]{3}\d{4} )?(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:\] \[[^\]\n]{1,80}\/WARN(?:ING)?\](?: \[[^\]\n]{0,120}\])?| WARN(?:ING)?\]): ?$/;
const AMOUNT = /^Can't keep up![^\n]{0,120}? Running (\d{1,9})ms (?:or (\d{1,9}) ticks? behind|behind, skipping (\d{1,9}) tick)/;
const STAMP = /^\[(?:\d{1,2}[A-Za-z]{3}\d{4} )?(\d{2}):(\d{2}):(\d{2})/m;
const STAMPS = /^\[(?:\d{1,2}[A-Za-z]{3}\d{4} )?(\d{2}):(\d{2}):(\d{2})/gm;
const secondsOf = (hours, minutes, seconds) => {
    const [h, m, s] = [Number(hours), Number(minutes), Number(seconds)];
    return h < 24 && m < 60 && s < 60 ? h * 3600 + m * 60 + s : null;
};
/**
 * Reads the overload warnings out of the text of a log file. Understands the vanilla and Paper log format,
 * the older wording ("Running 2389ms behind, skipping 47 tick(s)") and the prefixes of Forge logs.
 * Never throws; a text without warnings or without time stamps gives an empty result.
 */
export const scanLog = (text) => {
    const events = [];
    let truncated = false;
    let worst = null;
    let lostMs = 0;
    const first = STAMP.exec(text.slice(0, 4000));
    const start = first ? secondsOf(first[1], first[2], first[3]) : null;
    // The clock of the line before, to notice midnight: a log only has the time of day.
    let clock = start === null ? -1 : start;
    let day = 0;
    let latest = start === null ? 0 : start;
    let from = 0;
    for (;;) {
        const at = text.indexOf(NEEDLE, from);
        if (at === -1)
            break;
        from = at + NEEDLE.length;
        const lineStart = text.lastIndexOf('\n', at) + 1;
        if (at - lineStart > 220)
            continue;
        const prefix = PREFIX.exec(text.slice(lineStart, at));
        if (!prefix)
            continue;
        const amount = AMOUNT.exec(text.slice(at, at + 260));
        const seconds = secondsOf(prefix[1], prefix[2], prefix[3]);
        if (!amount || seconds === null)
            continue;
        if (events.length >= MAX_EVENTS) {
            truncated = true;
            break;
        }
        // Lines of different threads can be a second out of order; a real step back means a new day.
        if (clock !== -1 && seconds + 60 < clock)
            day += DAY;
        clock = seconds;
        latest = Math.max(latest, day + seconds);
        const ticks = amount[2] || amount[3];
        const event = { at: latest, behindMs: Number(amount[1]), ticks: ticks ? Number(ticks) : null };
        events.push(event);
        lostMs += event.behindMs;
        if (!worst || event.behindMs > worst.behindMs)
            worst = event;
    }
    // The last time stamp of the file is where the log ends.
    let end = null;
    const tail = text.slice(-8000);
    let match;
    let last = null;
    STAMPS.lastIndex = 0;
    while ((match = STAMPS.exec(tail)))
        last = match;
    const lastClock = last ? secondsOf(last[1], last[2], last[3]) : null;
    if (lastClock !== null) {
        if (clock !== -1 && lastClock + 60 < clock)
            day += DAY;
        end = Math.max(latest, day + lastClock);
    }
    else if (events.length)
        end = latest;
    return { events, truncated, worst, lostMs, start: start === null && events.length ? events[0].at : start, end };
};
/**
 * Cuts the time the log covers into `count` equal slices and says how many warnings fell into each.
 * Returns an empty list when the log has no time stamps.
 */
export const toBuckets = (scan, count) => {
    if (scan.start === null || scan.end === null || count < 1)
        return [];
    const start = scan.start;
    // A log of a few seconds still gets a span, so nothing is divided by zero.
    const span = Math.max(60, scan.end - start);
    const buckets = Array.from({ length: count }, (_, index) => ({
        from: start + (span * index) / count,
        to: start + (span * (index + 1)) / count,
        count: 0,
        worstMs: 0,
    }));
    for (const event of scan.events) {
        const index = Math.max(0, Math.min(count - 1, Math.floor(((event.at - start) / span) * count)));
        buckets[index].count++;
        buckets[index].worstMs = Math.max(buckets[index].worstMs, event.behindMs);
    }
    return buckets;
};
const two = (value) => String(value).padStart(2, '0');
/** Seconds of the log's clock as a time of day: "13:02", or "13:02:41" with `seconds`. */
export const clockText = (at, seconds = false) => {
    const time = ((Math.floor(at) % DAY) + DAY) % DAY;
    const text = `${two(Math.floor(time / 3600))}:${two(Math.floor((time % 3600) / 60))}`;
    return seconds ? `${text}:${two(time % 60)}` : text;
};
/** How far behind, in words: "2.4 s" below a minute, "1 min 12 s" above. */
export const behindText = (ms) => {
    const seconds = ms / 1000;
    if (seconds < 60)
        return `${seconds.toFixed(1)} s`;
    const whole = Math.round(seconds);
    if (whole < 3600)
        return whole % 60 ? `${Math.floor(whole / 60)} min ${whole % 60} s` : `${whole / 60} min`;
    const minutes = Math.round(whole / 60);
    return minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} h`;
};
