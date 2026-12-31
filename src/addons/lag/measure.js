// Turns the answers of "tps" and "mspt" and the resource numbers into one verdict in words.
//
// The game wants to run 20 ticks a second, so it has 50 ms for each tick. While a tick takes less, the
// server keeps up (20 TPS) and the rest of the time it waits. Once a tick takes longer the game slows down.
const WINDOWS = ['5s', '10s', '1m'];
/**
 * Reads the answer of Paper's "mspt" command, a line such as "◴ 12.4/8.1/31.0, 12.1/7.9/35.2, 12.6/7.5/48.9"
 * (average/minimum/maximum for the last 5 seconds, 10 seconds and minute). Null when no line has three such
 * groups, as on software without the command.
 */
export const parseMsptTable = (lines) => {
    for (const line of lines) {
        const groups = line.match(/\d+(?:\.\d+)?\/\d+(?:\.\d+)?\/\d+(?:\.\d+)?/g);
        if (!groups || groups.length < 3)
            continue;
        const table = groups.slice(0, 3).map((group, index) => {
            const [avg, min, max] = group.split('/').map(Number);
            return { window: WINDOWS[index], avg, min, max };
        });
        if (table.every((row) => isFinite(row.avg) && isFinite(row.min) && isFinite(row.max)))
            return table;
    }
    return null;
};
/** How a server says that it does not know a command (vanilla and Paper, then Spigot). */
export const REFUSAL = /^Unknown (or incomplete )?command/i;
/** The line that answers "tps", and the line that answers "mspt". */
export const TPS_ANSWER = /TPS from last/i;
export const MSPT_ANSWER = /\d\/\d+(?:\.\d+)?\/\d/;
/**
 * Sorts the lines that came back for a command: 'answered' when one of them is the answer, 'refused' when
 * the server said it does not know the command, 'late' when neither arrived in time.
 */
export const answerState = (lines, answer) => lines.some((line) => answer.test(line))
    ? 'answered'
    : lines.some((line) => REFUSAL.test(line))
        ? 'refused'
        : 'late';
/** Share of the memory limit in use, 0 to 100; null when either number is missing. */
export const memoryShare = (used, limit) => used !== null && limit ? Math.min(100, (used / limit) * 100) : null;
const WORDS = { smooth: 'Smooth', strained: 'Strained', lagging: 'Lagging' };
const CAUSES = { none: 'Nothing wrong', tick: 'Tick time', memory: 'Memory' };
const worse = (a, b) => (a === 'lagging' || b === 'lagging' ? 'lagging' : a === 'smooth' ? b : a);
/**
 * The verdict for one measurement. Lagging: under 18 TPS, or a tick takes 50 ms or more on average over the
 * last minute. Strained: under 19.5 TPS, 40 ms or more over the last minute, or 50 ms or more over the last
 * five seconds. Memory is named as the likely bottleneck when the server is not smooth and at least 90% of
 * its memory is in use; otherwise the tick time is. Returns null when there is neither a TPS nor a tick time
 * to go by.
 */
export const judge = (input) => {
    const tps = input.tps && isFinite(input.tps[0]) ? input.tps[0] : null;
    const minute = input.mspt ? input.mspt[2] : null;
    const recent = input.mspt ? input.mspt[0] : null;
    if (tps === null && !minute)
        return null;
    let level = 'smooth';
    if (tps !== null)
        level = worse(level, tps < 18 ? 'lagging' : tps < 19.5 ? 'strained' : 'smooth');
    if (minute)
        level = worse(level, minute.avg >= 50 ? 'lagging' : minute.avg >= 40 ? 'strained' : 'smooth');
    if (recent && recent.avg >= 50)
        level = worse(level, 'strained');
    const memory = memoryShare(input.memoryBytes, input.memoryLimitBytes);
    const bottleneck = level === 'smooth' ? 'none' : memory !== null && memory >= 90 ? 'memory' : 'tick';
    const tickText = minute ? `A tick takes ${minute.avg.toFixed(1)} ms on average` : null;
    const tpsText = tps !== null ? `${tps.toFixed(1)} TPS` : null;
    let detail;
    if (level === 'smooth') {
        detail = minute
            ? `${tickText}, out of the 50 ms the game has for it. The server keeps up${tpsText ? ` at ${tpsText}` : ''}.`
            : `The server holds ${tpsText}, and 20 is full speed.`;
    }
    else if (level === 'strained') {
        detail =
            minute && minute.avg >= 40
                ? `${tickText}. At 50 ms the game starts to slow down, so there is little room left.`
                : recent && recent.avg >= 50
                    ? `Over the last five seconds a tick took ${recent.avg.toFixed(1)} ms, more than the 50 ms the game has for it. Over the last minute it still kept up.`
                    : `The server dipped to ${tpsText} over the last minute. 20 is full speed.`;
    }
    else {
        detail =
            minute && minute.avg >= 50
                ? `${tickText}, more than the 50 ms the game has for it${tpsText ? `. The game runs at ${tpsText} instead of 20` : ''}.`
                : `The game runs at ${tpsText} instead of 20, so everything in it is slower than it should be.`;
    }
    let advice;
    if (bottleneck === 'none') {
        advice = 'Nothing to do right now.';
    }
    else if (bottleneck === 'memory') {
        advice = `Memory is ${Math.round(memory)}% full. When Java runs out of room it stops the game again and again to tidy up. Lower the view distance or give the server more memory.`;
    }
    else {
        advice =
            level === 'lagging'
                ? 'The game loop itself is too slow. Work through the settings below, then profile with spark to see what uses the time.'
                : 'It keeps up for now, but more players or larger farms will tip it over. Check the settings below.';
        if (input.cpu !== null && input.cpuLimit && input.cpu >= input.cpuLimit * 0.9) {
            advice += ` The server is also using all the CPU it is allowed (${Math.round(input.cpu)}% of ${Math.round(input.cpuLimit)}%).`;
        }
    }
    return { level, bottleneck, word: WORDS[level], cause: CAUSES[bottleneck], detail, advice };
};
