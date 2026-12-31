import { blameLine, blameTrace, entryEnd, errorAfter, excerptsOf, javaForClassVersion, nameFromJar, parseLogLine, startsEntry, toServerPath, } from './text.js';
import { describeDimension, isCrashReport, isJvmCrash, parseCrashReport, parseJvmCrash, readPosition, regionOf, sectionOf, } from './report.js';
const CHAT = /^(?:\[Not Secure\] )?<[^>]{1,48}> |^\[[^\]]{1,24}\] <[^>]{1,48}> | issued server command: /;
/** True for a line of player chat or a command a player typed: text players choose, which proves nothing. */
const isChat = (line) => CHAT.test(parseLogLine(line).message);
const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const unique = (items) => Array.from(new Set(items));
const listOf = (items, max = 3) => items.length <= max ? items.join(', ') : `${items.slice(0, max).join(', ')} and ${items.length - max} more`;
/** The plugin a log line speaks for: the "[Name]" at the start of its message. */
const speaker = (line) => {
    const match = /^\[([A-Za-z0-9_.+ -]{1,40})\] /.exec(parseLogLine(line).message);
    return match && !/^(STDOUT|STDERR|Server|Minecraft|bootstrap|main)$/i.test(match[1]) ? match[1] : null;
};
/** The index of the line that starts the log entry `index` belongs to. */
const entryStart = (lines, index) => {
    let at = index;
    while (at > 0 && !startsEntry(lines[at]) && index - at < 80)
        at--;
    return at;
};
/** The first line in [from, to) the pattern matches, or -1. */
const lineIn = (lines, from, to, pattern) => {
    for (let at = Math.max(0, from); at < Math.min(lines.length, to); at++)
        if (pattern.test(lines[at]))
            return at;
    return -1;
};
const pluginActions = (name, file) => [
    { kind: 'page', page: 'plugins' },
    { kind: 'disable-plugin', plugin: name, file },
];
// ---------------------------------------------------------------------------------------------
// Memory
// ---------------------------------------------------------------------------------------------
const MEMORY_STEPS = [
    'Give the server more memory if your plan allows it, or ask your host.',
    'Lower view-distance and simulation-distance in Server Config: fewer loaded chunks need less memory.',
    'Remove plugins or mods you do not need. If the crashes began after you added one, take that one out first.',
    'Restart the server instead of using /reload, which leaves old plugin data in memory.',
];
const memory = (scan) => {
    const groups = {};
    const add = (kind, index, detail = '') => {
        groups[kind] = groups[kind] || { hits: [], detail };
        groups[kind].hits.push(index);
    };
    scan.find(/java\.lang\.OutOfMemoryError(?::\s*(.*))?/).forEach(({ index, match }) => {
        const detail = (match[1] || '').trim();
        const kind = /Metaspace|Compressed class space/i.test(detail)
            ? 'metaspace'
            : /native thread/i.test(detail)
                ? 'threads'
                : 'heap';
        add(kind, index, detail);
    });
    scan.find(/insufficient memory for the Java Runtime Environment/).forEach(({ index }) => add('native', index));
    scan.find(/Could not reserve enough space for .*heap|Invalid (?:maximum|initial) heap size|Initial heap size set to a larger value than the maximum heap size|Too small (?:maximum|initial) heap/).forEach(({ index }) => add('startup', index));
    const base = { rule: 'out-of-memory', confidence: 'certain', fatal: true };
    const out = [];
    if (groups.heap) {
        const detail = groups.heap.detail ? ` ("${groups.heap.detail.slice(0, 80)}")` : '';
        out.push({
            ...base,
            key: 'out-of-memory:heap',
            title: 'The server ran out of memory',
            explanation: `Java used up all the memory it is allowed to use${detail}. ` +
                'When that happens the server freezes, throws errors everywhere, or stops.',
            steps: MEMORY_STEPS,
            actions: [
                { kind: 'page', page: 'config' },
                { kind: 'page', page: 'startup' },
            ],
            hits: groups.heap.hits,
        });
    }
    if (groups.metaspace) {
        out.push({
            ...base,
            key: 'out-of-memory:metaspace',
            title: 'Java ran out of room for plugin and mod code',
            explanation: 'Besides the memory for the world, Java keeps the code of every plugin and mod in an area called ' +
                'Metaspace, and that area is full. This mostly happens after /reload or with a very large set of mods.',
            steps: [
                'Restart the server. Do not use /reload: every reload loads all plugin code a second time.',
                'If it happens right after the start, the server needs more memory for this many plugins or mods: ' +
                    'ask your host for more, or remove some.',
            ],
            actions: [{ kind: 'page', page: 'startup' }],
            hits: groups.metaspace.hits,
        });
    }
    if (groups.threads) {
        out.push({
            ...base,
            key: 'out-of-memory:threads',
            title: 'The server could not start another thread',
            explanation: 'Java was not allowed to start one more worker thread. The limit of the machine or of this server ' +
                'is used up, which usually means a plugin or mod keeps starting threads and never stops them.',
            steps: [
                'Restart the server. If it comes back after a while, a plugin or mod is leaking threads.',
                'Take out what you added last and see whether it stops.',
                'If it happens right at the start, ask your host: the limit for this server may be set too low.',
            ],
            hits: groups.threads.hits,
        });
    }
    if (groups.native) {
        out.push({
            ...base,
            key: 'out-of-memory:native',
            title: 'The machine had no memory left for Java',
            explanation: 'Java asked the system for memory and got none, so it stopped at once. This is about the whole ' +
                'server container or machine, not only the part Java uses for the world.',
            steps: [
                'Leave room between the memory Java may use and the memory of the server: Java needs some on top. ' +
                    'If your start command has -Xmx, set it to about 85% of the server memory (Startup).',
                'Or ask your host for more memory.',
                'If the server is small and other servers share the machine, your host has to look at it.',
            ],
            actions: [{ kind: 'page', page: 'startup' }],
            hits: groups.native.hits,
        });
    }
    if (groups.startup) {
        out.push({
            ...base,
            key: 'out-of-memory:startup',
            title: 'Java could not get the memory the start command asks for',
            explanation: 'The start command tells Java how much memory to take. That amount is not available or not valid, ' +
                'so Java stopped before the game was loaded.',
            steps: [
                'Open Startup and check the memory setting: it must not be higher than the memory of this server.',
                'If you cannot change it there, ask your host to correct the start command.',
            ],
            actions: [{ kind: 'page', page: 'startup' }],
            hits: groups.startup.hits,
        });
    }
    return out;
};
/** Reads the daemon's lines about the LAST crash in the text. */
const daemonCrash = (lines) => {
    const crash = { crashed: false, exitCode: null, outOfMemory: null, restartAborted: false, hits: [] };
    let last = -1;
    for (let at = lines.length - 1; at >= 0 && last < 0; at--) {
        if (/Detected server process in a crashed state/.test(lines[at]))
            last = at;
    }
    if (last < 0)
        return crash;
    crash.crashed = true;
    crash.hits.push(last);
    for (let at = last + 1; at < Math.min(lines.length, last + 8); at++) {
        const code = /Exit code: (-?\d+)/.exec(lines[at]);
        const oom = /Out of memory: (true|false)/.exec(lines[at]);
        if (code && crash.exitCode === null) {
            crash.exitCode = Number(code[1]);
            crash.hits.push(at);
        }
        else if (oom && crash.outOfMemory === null) {
            crash.outOfMemory = oom[1] === 'true';
            crash.hits.push(at);
        }
        else if (/Aborting automatic restart/.test(lines[at])) {
            crash.restartAborted = true;
            crash.hits.push(at);
        }
    }
    return crash;
};
/**
 * What the node's daemon reported about the last time the server process died, read from console lines.
 * Everything is false or null when the console holds no such report.
 */
export const readSignals = (sources) => {
    const signals = { crashed: false, exitCode: null, outOfMemory: null, restartAborted: false };
    sources
        .filter((source) => source.kind === 'console')
        .forEach((source) => {
        const { crashed, exitCode, outOfMemory, restartAborted } = daemonCrash(source.lines);
        if (crashed)
            Object.assign(signals, { crashed, exitCode, outOfMemory, restartAborted });
    });
    return signals;
};
const JVM_CRASH_STEPS = [
    'Start the server again. A single crash like this can be a one-off.',
    'If it comes back, choose another Java image on the Startup page. A newer build of the same Java version is the first thing to try.',
    'If the crash names a library that belongs to a plugin or mod, update or remove that one.',
    'If it keeps happening with different details each time, ask your host to check the memory of the machine.',
];
const killed = (scan) => {
    const crash = daemonCrash(scan.lines);
    if (!crash.crashed)
        return [];
    if (crash.outOfMemory) {
        return [
            {
                key: 'container-memory',
                rule: 'process-killed',
                title: 'The server was stopped for using too much memory',
                explanation: 'The server used more memory than its limit, so the system stopped it at once' +
                    (crash.exitCode === null ? '' : ` (exit code ${crash.exitCode})`) +
                    '. Java had no time to write an error, which is why the log simply ends.',
                steps: [
                    'Ask your host for more memory, or move to a bigger plan.',
                    'Leave room between the memory Java may use and the limit of the server: Java needs some on top. ' +
                        'If your start command has -Xmx, set it to about 85% of the limit (Startup).',
                    'Fewer plugins, fewer mods and a lower view-distance all lower the memory the server needs.',
                ],
                confidence: 'certain',
                fatal: true,
                actions: [
                    { kind: 'page', page: 'startup' },
                    { kind: 'page', page: 'config' },
                ],
                hits: crash.hits,
                before: 0,
                after: 0,
            },
        ];
    }
    if (crash.exitCode === 137) {
        return [
            {
                key: 'process-killed',
                rule: 'process-killed',
                title: 'The server process was killed from outside',
                explanation: 'Something outside the game stopped the server at once (exit code 137), so it could not save or ' +
                    'write an error. Most often the machine ran out of memory, or the host stopped the server.',
                steps: [
                    'Start the server again and watch the memory on the Console page for a while.',
                    'If memory climbs to the limit before it dies, the server needs more memory or fewer plugins and mods.',
                    'If it happens again without that, ask your host: they can see why the process was stopped.',
                ],
                confidence: 'likely',
                fatal: true,
                actions: [{ kind: 'page', page: 'console' }],
                hits: crash.hits,
                before: 0,
                after: 0,
            },
        ];
    }
    if (crash.exitCode === 134 || crash.exitCode === 139) {
        return [
            {
                key: 'jvm-crash',
                rule: 'jvm-crash',
                title: 'Java itself crashed',
                explanation: `The Java program that runs the server broke down (exit code ${crash.exitCode}). This is not an ` +
                    'ordinary game error. Java usually leaves a file named hs_err_pid… in the server folder with the details.',
                steps: JVM_CRASH_STEPS,
                confidence: 'likely',
                fatal: true,
                actions: [{ kind: 'page', page: 'startup' }],
                hits: crash.hits,
                before: 0,
                after: 0,
            },
        ];
    }
    return [];
};
const jvmCrash = (scan) => {
    if (!isJvmCrash(scan.lines))
        return [];
    const crash = parseJvmCrash(scan.lines);
    // "No memory" is the memory rule's finding; this one is for a real breakdown.
    if (crash.outOfMemory || (crash.signal === null && crash.frame === null))
        return [];
    const inJava = !!crash.frame && /^V\s/.test(crash.frame);
    const where = crash.library
        ? inJava
            ? ` It happened inside Java's own code (${crash.library}).`
            : ` It happened in the library ${crash.library}, which belongs to Java, to the system, or to a plugin or mod.`
        : crash.frame
            ? ` It happened in: ${crash.frame.slice(0, 160)}.`
            : '';
    return [
        {
            key: 'jvm-crash',
            rule: 'jvm-crash',
            title: `Java itself crashed${crash.signal ? ` (${crash.signal})` : ''}`,
            explanation: 'The Java program that runs the server broke down. This is not an ordinary game error: Java wrote ' +
                `the details to ${scan.source.name}.${where}`,
            steps: JVM_CRASH_STEPS,
            confidence: 'likely',
            fatal: true,
            actions: [{ kind: 'page', page: 'startup' }],
            hits: [crash.signalLine, crash.frameLine].filter((line) => line >= 0),
            before: 1,
            after: 1,
        },
    ];
};
// ---------------------------------------------------------------------------------------------
// Things that keep the server from starting
// ---------------------------------------------------------------------------------------------
const port = (scan) => {
    const out = [];
    const failed = scan.find(/FAILED TO BIND TO PORT/);
    const covered = new Set();
    if (failed.length) {
        const index = failed[failed.length - 1].index;
        const wrongAddress = lineIn(scan.lines, index, index + 6, /Cannot assign requested address/);
        const reason = lineIn(scan.lines, index, index + 6, /Address already in use|Cannot assign requested address/i);
        failed.forEach((hit) => {
            for (let at = hit.index; at < hit.index + 6; at++)
                covered.add(at);
        });
        let number = null;
        for (let at = index; at >= Math.max(0, index - 60) && number === null; at--) {
            const started = /Starting Minecraft server on \S*?:(\d{1,5})\b/i.exec(scan.lines[at]);
            if (started)
                number = started[1];
        }
        const hits = failed.map((hit) => hit.index).concat(reason >= 0 ? [reason] : []);
        if (wrongAddress >= 0) {
            out.push({
                key: 'bind-address',
                rule: 'port-in-use',
                title: 'The server cannot use the address in server.properties',
                explanation: 'The setting server-ip names an address this machine does not have, so the server could not ' +
                    `open its port${number ? ` (${number})` : ''} and stopped.`,
                steps: [
                    'Open server.properties and leave server-ip empty (or set it to 0.0.0.0).',
                    'Save and start the server again.',
                ],
                confidence: 'certain',
                fatal: true,
                actions: [
                    { kind: 'edit', path: '/server.properties' },
                    { kind: 'page', page: 'network' },
                ],
                hits,
                after: 3,
            });
        }
        else {
            out.push({
                key: 'port-in-use',
                rule: 'port-in-use',
                title: number ? `Port ${number} is already in use` : 'The server port is already in use',
                explanation: `The server could not open its port${number ? ` (${number})` : ''} because another program is ` +
                    'using it, so it stopped. Most often an earlier copy of this server is still running.',
                steps: [
                    'Stop the server completely. If it does not stop, use Kill on the Console page.',
                    'Wait a few seconds, then start it again.',
                    'Check that server-port in server.properties is the port given to this server (see Network).',
                    'If it still fails, ask your host: another server may be using your port.',
                ],
                confidence: 'certain',
                fatal: true,
                actions: [
                    { kind: 'edit', path: '/server.properties' },
                    { kind: 'page', page: 'network' },
                ],
                hits,
                after: 3,
            });
        }
    }
    const others = scan
        .find(/BindException: Address already in use|bind\(\.\.\) failed: Address already in use/)
        .filter((hit) => !covered.has(hit.index));
    if (others.length) {
        const name = speaker(scan.lines[entryStart(scan.lines, others[0].index)]);
        out.push({
            key: `port-in-use:${(name || 'other').toLowerCase()}`,
            rule: 'port-in-use',
            title: name ? `${name} could not open its port` : 'A plugin or mod could not open its port',
            explanation: `${name || 'A plugin or mod'} wanted a network port of its own (for a web map, votes, a query or the ` +
                'like), but that port is taken. The server runs, but that feature does not work.',
            steps: [
                'Open its config file and look for a port setting.',
                'Ask your host for an extra port on the Network page and use that number, or turn the feature off.',
                'Restart the server.',
            ],
            culprit: name ? { kind: 'plugin', name, version: null, file: null } : null,
            confidence: 'likely',
            fatal: false,
            actions: [{ kind: 'page', page: 'network' }],
            hits: others.map((hit) => hit.index),
            after: 2,
        });
    }
    return out;
};
const eula = (scan) => {
    const hits = scan.find(/You need to agree to the EULA in order to run the server/);
    if (!hits.length)
        return [];
    const failed = scan.find(/Failed to load eula\.txt/);
    return [
        {
            key: 'eula',
            rule: 'eula',
            title: 'The Minecraft EULA is not accepted',
            explanation: 'Minecraft does not start until you agree to its End User Licence Agreement. ' +
                'The server wrote the file eula.txt and stopped.',
            steps: [
                'Open eula.txt and read the licence it links to.',
                'If you agree, change eula=false to eula=true and save.',
                'Start the server.',
            ],
            confidence: 'certain',
            fatal: true,
            actions: [{ kind: 'edit', path: '/eula.txt' }],
            hits: failed.concat(hits).map((hit) => hit.index),
            before: 0,
            after: 0,
        },
    ];
};
const SERVER_CLASS = /^(net\/minecraft|io\/papermc|org\/bukkit|org\/spigotmc|com\/mojang|net\/minecraftforge|net\/neoforged|cpw\/mods|net\/fabricmc|org\/quiltmc|com\/destroystokyo|org\/purpurmc|net\/md_5\/bungee|com\/velocitypowered)\//;
const LOAD_FAILED = /Could not load (?:plugin )?'(?:plugins[\\/])?([^']+?\.jar)' in folder '([^']*)'/;
const javaSteps = (needs) => [
    `Open Startup and choose the Java ${needs} image in the list of Docker images.`,
    'Start the server again.',
    `If there is no Java ${needs} in the list, ask your host to add it.`,
];
const java = (scan) => {
    const out = [];
    const server = { hits: [], needs: 0, has: null };
    const tooNew = { hits: [], max: 0, has: null };
    scan.find(/UnsupportedClassVersionError: (\S+) has been compiled by a more recent version of the Java Runtime \(class file version (\d+)(?:\.\d+)?\), this version of the Java Runtime only recognizes class file versions up to (\d+)/).forEach(({ index, match }) => {
        const needs = javaForClassVersion(Number(match[2]));
        const has = javaForClassVersion(Number(match[3]));
        if (needs === null)
            return;
        const main = index > 0 && /LinkageError occurred while loading main class/.test(scan.lines[index - 1]);
        if (main || SERVER_CLASS.test(match[1])) {
            server.hits.push(...(main ? [index - 1, index] : [index]));
            server.needs = Math.max(server.needs, needs);
            server.has = has;
            return;
        }
        const start = entryStart(scan.lines, index);
        const loaded = LOAD_FAILED.exec(scan.lines[start]);
        const culprit = loaded
            ? { kind: 'plugin', name: nameFromJar(loaded[1]), version: null, file: loaded[1] }
            : blameTrace(scan.lines, index);
        const name = culprit ? culprit.name : 'A plugin or mod';
        out.push({
            key: `java-version:${(culprit ? culprit.name : match[1]).toLowerCase()}`,
            rule: 'java-version',
            title: `${name} needs Java ${needs}`,
            explanation: `${culprit && culprit.file ? `The file ${culprit.file}` : name} was built for Java ${needs}, but ` +
                `this server runs Java ${has === null ? 'of an older version' : has}, so it was not loaded.`,
            steps: [
                `Switch the server to Java ${needs} on the Startup page, if your Minecraft version supports it.`,
                `Or install an older version of ${culprit ? culprit.name : 'it'} that still works with ` +
                    `Java ${has === null ? 'your version' : has}.`,
            ],
            culprit,
            confidence: 'certain',
            fatal: false,
            actions: [{ kind: 'page', page: 'startup' }, ...(culprit ? pluginActions(culprit.name, culprit.file) : [])],
            hits: unique([start, index]),
            after: 2,
        });
    });
    scan.find(/Unsupported major\.minor version (\d+)/).forEach(({ index, match }) => {
        const needs = javaForClassVersion(Number(match[1]));
        if (needs === null)
            return;
        server.hits.push(index);
        server.needs = Math.max(server.needs, needs);
    });
    const needPatterns = [
        /requires running the server with Java (\d+)/i,
        /requires version (\d+)(?:\.\d+)* or later of (?:mod )?'?Java'?(?: \(java\))?(?:, but only the wrong version is present: (\d+))?/i,
        /Unsupported Java detected \((\d+)(?:\.\d+)?\)\. This version of Minecraft requires at least Java (\d+)/i,
        /requires (?:at least )?Java (\d+)\b/i,
    ];
    scan.lines.forEach((line, index) => {
        if (!/Java/.test(line))
            return;
        const newer = /Unsupported Java detected \((\d+)(?:\.\d+)?\)\. Only up to Java (\d+) is supported/i.exec(line);
        if (newer) {
            tooNew.hits.push(index);
            tooNew.max = Number(newer[2]);
            tooNew.has = javaForClassVersion(Number(newer[1]));
            return;
        }
        for (let at = 0; at < needPatterns.length; at++) {
            const match = needPatterns[at].exec(line);
            if (!match)
                continue;
            // The third pattern has the running version first and the needed one second.
            const needs = Number(at === 2 ? match[2] : match[1]);
            if (needs < 6 || needs > 60)
                continue;
            const who = speaker(line);
            if (who) {
                // A plugin speaking for itself: the server runs, the plugin does not.
                out.push({
                    key: `java-version:${who.toLowerCase()}`,
                    rule: 'java-version',
                    title: `${who} needs Java ${needs}`,
                    explanation: `The plugin ${who} says it needs Java ${needs}, which this server does not run, so it does not work.`,
                    steps: [
                        `Switch the server to Java ${needs} on the Startup page, if your Minecraft version supports it.`,
                        `Or install an older version of ${who} that works with the Java you have.`,
                    ],
                    culprit: { kind: 'plugin', name: who, version: null, file: null },
                    confidence: 'certain',
                    fatal: false,
                    actions: [{ kind: 'page', page: 'startup' }, ...pluginActions(who, null)],
                    hits: [index],
                    after: 1,
                });
                break;
            }
            server.hits.push(index);
            server.needs = Math.max(server.needs, needs);
            if (at === 1 && match[2])
                server.has = Number(match[2]);
            if (at === 2)
                server.has = javaForClassVersion(Number(match[1]));
            break;
        }
    });
    if (server.hits.length && server.needs) {
        out.unshift({
            key: 'java-version',
            rule: 'java-version',
            title: `Wrong Java version: this server needs Java ${server.needs}`,
            explanation: `The server software was built for Java ${server.needs}` +
                (server.has === null
                    ? ', and this server runs an older one'
                    : `, but this server runs Java ${server.has}`) +
                '. Java stops before the game can start.',
            steps: javaSteps(server.needs),
            confidence: 'certain',
            fatal: true,
            actions: [{ kind: 'page', page: 'startup' }],
            hits: unique(server.hits),
            after: 1,
        });
    }
    if (tooNew.hits.length) {
        out.unshift({
            key: 'java-too-new',
            rule: 'java-version',
            title: `This server version only runs on Java ${tooNew.max} or older`,
            explanation: `This version of the server software does not know Java ${tooNew.has === null ? 'this new' : tooNew.has}` + ` and refuses to start. It works with Java ${tooNew.max} at most.`,
            steps: [
                `Open Startup and choose the Java ${tooNew.max} image in the list of Docker images.`,
                'Or update the server software on the Versions page: newer builds run on newer Java.',
                'Start the server again.',
            ],
            confidence: 'certain',
            fatal: true,
            actions: [
                { kind: 'page', page: 'startup' },
                { kind: 'page', page: 'versions' },
            ],
            hits: tooNew.hits,
            after: 1,
        });
    }
    return out;
};
const serverJar = (scan) => {
    const missing = scan.find(/Error: Unable to access jarfile (\S+)/);
    const broken = scan.find(/Error: Invalid or corrupt jarfile (\S+)/);
    const out = [];
    if (missing.length) {
        const file = missing[missing.length - 1].match[1];
        out.push({
            key: 'server-jar-missing',
            rule: 'server-jar',
            title: `The server file ${file} is missing`,
            explanation: `The start command runs ${file}, but there is no such file in the server folder, so nothing started.`,
            steps: [
                'Install the server software on the Versions page. It puts the file in place.',
                `If you uploaded your own jar under another name, set "Server Jar File" on the Startup page to that name, or rename the file to ${file}.`,
            ],
            confidence: 'certain',
            fatal: true,
            actions: [
                { kind: 'page', page: 'versions' },
                { kind: 'page', page: 'startup' },
            ],
            hits: missing.map((hit) => hit.index),
            before: 0,
            after: 0,
        });
    }
    if (broken.length) {
        const file = broken[broken.length - 1].match[1];
        out.push({
            key: 'server-jar-broken',
            rule: 'server-jar',
            title: `The server file ${file} is damaged`,
            explanation: `Java could not open ${file}. The download or upload probably stopped half way, or the file is ` +
                'not a server jar at all.',
            steps: [
                'Install the server software again on the Versions page.',
                'If you upload the file yourself, upload it once more and wait until it has finished.',
            ],
            confidence: 'certain',
            fatal: true,
            actions: [{ kind: 'page', page: 'versions' }],
            hits: broken.map((hit) => hit.index),
            before: 0,
            after: 0,
        });
    }
    return out;
};
// ---------------------------------------------------------------------------------------------
// Plugins
// ---------------------------------------------------------------------------------------------
const pluginLoad = (scan) => {
    const out = [];
    const covered = new Set();
    const base = { rule: 'plugin-load', confidence: 'certain', fatal: false };
    scan.find(LOAD_FAILED).forEach(({ index, match }) => {
        const file = match[1];
        const end = entryEnd(scan.lines, index, 30);
        for (let at = index; at < end; at++)
            covered.add(at);
        const body = scan.lines.slice(index, end).join('\n');
        // A plugin built for a newer Java is the Java rule's finding.
        if (/UnsupportedClassVersionError/.test(body))
            return;
        const named = /to run '([^']+)'/.exec(body);
        const name = named ? named[1] : nameFromJar(file);
        const common = {
            ...base,
            culprit: { kind: 'plugin', name, version: null, file },
            actions: pluginActions(name, file),
            hits: [index],
            after: 4,
        };
        const key = `plugin-load:${name.toLowerCase()}`;
        if (/UnknownDependencyException/.test(body)) {
            const list = /Unknown\/missing dependency plugins: \[([^\]]+)\]/.exec(body);
            const one = /Unknown dependency ([^\s.]+)\./.exec(body) || /UnknownDependencyException: ([\w.+-]+)\s*$/m.exec(body);
            const needs = list ? list[1].split(',').map((item) => item.trim()) : one ? [one[1]] : [];
            const what = needs.length ? listOf(needs) : 'another plugin';
            out.push({
                ...common,
                key,
                title: `${name} needs ${what}, which is not installed`,
                explanation: `The plugin file ${file} was not loaded because it depends on ` +
                    (needs.length === 1 ? `the plugin ${what}` : needs.length ? `these plugins: ${what}` : what) +
                    ', and the server does not have it.',
                steps: [
                    `Install ${what} on the Plugins page.`,
                    'Restart the server.',
                    `If you do not use ${name} any more, switch it off instead.`,
                ],
            });
        }
        else if (/Invalid plugin\.yml|does not contain plugin\.yml|InvalidDescriptionException/.test(body)) {
            out.push({
                ...common,
                key,
                title: `${file} is not a working plugin`,
                explanation: `The server found no valid plugin description (plugin.yml) in ${file}. The file is damaged, or it ` +
                    'is not a plugin for this kind of server: for example a Fabric or Forge mod, or a plugin for a proxy.',
                steps: [
                    'Download the plugin again from its official page and pick the build for your server software.',
                    'Replace the file and restart the server.',
                    'Until then you can switch the file off, so the error goes away.',
                ],
            });
        }
        else if (/Unsupported API version/.test(body)) {
            const version = /Unsupported API version (\S+)/.exec(body);
            out.push({
                ...common,
                key,
                title: `${name} was made for a newer Minecraft version`,
                explanation: `The plugin file ${file} asks for server version ${version ? version[1] : 'newer than yours'}, ` +
                    'which this server does not have yet, so it was not loaded.',
                steps: [
                    `Install the version of ${name} that is made for your Minecraft version.`,
                    'Or update the server software on the Versions page.',
                ],
                actions: [...pluginActions(name, file), { kind: 'page', page: 'versions' }],
            });
        }
        else if (/ZipException|zip END header not found|error in opening zip file|zip file is empty/i.test(body)) {
            out.push({
                ...common,
                key,
                title: `${file} is damaged`,
                explanation: `The server could not open the plugin file ${file}. The download or upload probably stopped ` +
                    'half way.',
                steps: ['Download or upload the plugin again and wait until it has finished.', 'Restart the server.'],
            });
        }
        else {
            const reason = errorAfter(scan.lines, index);
            out.push({
                ...common,
                key,
                title: `The plugin file ${file} could not be loaded`,
                explanation: `The server skipped ${file}.` +
                    (reason ? ` The reason it gave: ${reason}` : ' It gave no clear reason.'),
                steps: [
                    `Install the version of ${name} that is made for your Minecraft version and server software.`,
                    'Check its page for other plugins it needs and install those.',
                    'If it keeps failing, switch it off and restart.',
                ],
            });
        }
    });
    scan.find(/Ambiguous plugin name [`']([^`']+)' for files [`']([^`']+)' and [`']([^`']+)' in/).forEach(({ index, match }) => {
        const [, name, first, second] = match;
        out.push({
            ...base,
            key: `plugin-twice:${name.toLowerCase()}`,
            title: `The plugin ${name} is installed twice`,
            explanation: `${first} and ${second} are the same plugin. The server loads only one of them, and not always ` +
                'the newer one.',
            steps: [
                'Keep the newer file and remove or switch off the other one on the Plugins page.',
                'Restart the server.',
            ],
            culprit: { kind: 'plugin', name, version: null, file: null },
            actions: [{ kind: 'page', page: 'plugins' }],
            hits: [index],
            after: 0,
        });
    });
    // Short forms some servers and plugins print: "[Shop] Could not load: unknown dependency Vault".
    scan.find(/unknown dependency:? ([A-Za-z0-9_.+-]+)/i).forEach(({ index, match }) => {
        if (covered.has(index))
            return;
        const name = speaker(scan.lines[index]);
        if (!name)
            return;
        const needs = match[1].replace(/\.$/, '');
        out.push({
            ...base,
            key: `plugin-load:${name.toLowerCase()}`,
            title: `${name} needs ${needs}, which is not installed`,
            explanation: `The plugin ${name} was not loaded because it depends on the plugin ${needs}, and the server does not have it.`,
            steps: [
                `Install ${needs} on the Plugins page.`,
                'Restart the server.',
                `If you do not use ${name} any more, switch it off instead.`,
            ],
            culprit: { kind: 'plugin', name, version: null, file: null },
            actions: pluginActions(name, null),
            hits: [index],
            after: 0,
        });
    });
    return out;
};
const PLUGIN_ERRORS = [
    { pattern: /Error occurred while enabling (.+?) v(\S+) \(Is it up to date\?\)/, start: true, name: 1 },
    { pattern: / initializing (.+?) v(\S+) \(Is it up to date\?\)/, start: true, name: 1 },
    {
        pattern: /Error occurred while disabling (.+?) v(\S+)/,
        start: false,
        name: 1,
        during: () => 'while shutting down',
    },
    {
        pattern: /Could not pass event (\w+) to (.+?) v(\S+)/,
        start: false,
        name: 2,
        during: (match) => `while handling ${match[1]}`,
    },
    {
        pattern: /Unhandled exception executing command '([^']*)' in plugin (.+?) v(\S+)/,
        start: false,
        name: 2,
        during: (match) => `in its command /${match[1]}`,
    },
    {
        pattern: /Task #\d+ for (.+?) v(\S+) generated an exception/,
        start: false,
        name: 1,
        during: () => 'in a timed task',
    },
    {
        pattern: /Plugin (.+?) v(\S+) generated an exception while executing task/,
        start: false,
        name: 1,
        during: () => 'in a timed task',
    },
];
const pluginError = (scan) => {
    const plugins = new Map();
    scan.lines.forEach((line, index) => {
        // Every pattern has " v" before the version; this skips nearly all lines at once.
        if (!/ v\S/.test(line))
            return;
        for (const item of PLUGIN_ERRORS) {
            const match = item.pattern.exec(line);
            if (!match)
                continue;
            const name = match[item.name].trim();
            const id = name.toLowerCase();
            const entry = plugins.get(id) || {
                name,
                version: match[item.name + 1].replace(/[),.;:]+$/, ''),
                file: null,
                start: [],
                run: [],
                during: [],
            };
            (item.start ? entry.start : entry.run).push(index);
            if (item.during)
                entry.during.push(item.during(match));
            if (!entry.file) {
                const blamed = blameTrace(scan.lines, index);
                entry.file = blamed && blamed.file ? blamed.file : null;
            }
            plugins.set(id, entry);
            break;
        }
    });
    return Array.from(plugins.values()).map((plugin) => {
        const first = plugin.start.length ? plugin.start[0] : plugin.run[0];
        const reason = errorAfter(scan.lines, first);
        const full = `${plugin.name} ${plugin.version}`;
        const failed = plugin.start.length > 0;
        const during = unique(plugin.during);
        return {
            key: `plugin-error:${plugin.name.toLowerCase()}`,
            rule: 'plugin-error',
            title: failed ? `${full} failed to start` : `${full} is throwing errors`,
            explanation: failed
                ? `The plugin ${plugin.name} (version ${plugin.version}) hit an error while the server was starting ` +
                    `it, so it is off for this run.${reason ? ` The error: ${reason}` : ''}`
                : `The plugin ${plugin.name} (version ${plugin.version}) ran into an error ` +
                    `${plural(plugin.run.length, 'time')}${during.length ? ` (${listOf(during, 2)})` : ''}. The server ` +
                    `keeps running, but that part of the plugin does not work.${reason ? ` The error: ${reason}` : ''}`,
            steps: [
                `Update ${plugin.name} to the newest version made for your Minecraft version (Plugins page).`,
                'If the error names a config file or a plugin that is missing, fix that first.',
                'If it keeps failing, switch the plugin off and restart. Then tell its author and include the lines below.',
            ],
            culprit: { kind: 'plugin', name: plugin.name, version: plugin.version, file: plugin.file },
            confidence: 'certain',
            fatal: false,
            actions: pluginActions(plugin.name, plugin.file),
            hits: plugin.start.concat(plugin.run),
            after: 4,
        };
    });
};
// ---------------------------------------------------------------------------------------------
// Freezes
// ---------------------------------------------------------------------------------------------
const GAME_FRAME = /^(java\.|javax\.|jdk\.|sun\.|com\.sun\.|net\.minecraft\.|com\.mojang\.|org\.bukkit\.|org\.spigotmc\.|io\.papermc\.|com\.destroystokyo\.|co\.aikar\.|io\.netty\.|org\.apache\.|com\.google\.|it\.unimi\.|ca\.spottedleaf\.|net\.minecraftforge\.|net\.neoforged\.|net\.fabricmc\.|cpw\.mods\.|org\.spongepowered\.|net\.md_5\.|org\.purpurmc\.|gg\.pufferfish\.|knot\/\/net\.minecraft\.)/;
/** What the main thread was busy with, from the watchdog's dump after line `index`. */
const stuckIn = (lines, index) => {
    const start = lineIn(lines, index, index + 60, /Current Thread: Server thread|"Server thread"/);
    if (start < 0)
        return { culprit: null, frame: null, line: -1 };
    for (let at = start + 1; at < Math.min(lines.length, start + 60); at++) {
        const text = parseLogLine(lines[at]).message.trim();
        if (/^-{6,}$/.test(text) || /^Current Thread: /.test(text))
            break;
        const culprit = blameLine(lines[at]);
        if (culprit)
            return { culprit, frame: null, line: at };
        const frame = text.replace(/^at\s+/, '').replace(/^(?:[\w.]+@[\w.+-]+\/|app\/\/)/, '');
        if (!/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$<>]*)+\(/.test(frame) || GAME_FRAME.test(frame))
            continue;
        return { culprit: null, frame: frame.replace(/\(.*$/, ''), line: at };
    }
    return { culprit: null, frame: null, line: -1 };
};
const watchdog = (scan) => {
    const stopped = scan
        .find(/The server has stopped responding!|A single server tick took [\d.]+ seconds \(should be max/)
        .map((hit) => hit.index);
    const watching = !!scan.report && /^Watching Server$/i.test(scan.report.description || '');
    if (stopped.length || watching) {
        const index = stopped.length ? stopped[0] : scan.report.descriptionLine;
        const stuck = stopped.length
            ? stuckIn(scan.lines, index)
            : { culprit: blameTrace(scan.lines, scan.report.exceptionLine, 60), frame: null, line: -1 };
        const culprit = stuck.culprit;
        return [
            {
                key: 'watchdog',
                rule: 'watchdog',
                title: 'The server froze and was stopped',
                explanation: 'The main part of the server did not answer for a long time (60 seconds unless you changed it), ' +
                    'so its watchdog stopped it. Something kept it busy: a plugin or mod, a very large world edit, or a slow disk.' +
                    (culprit
                        ? ` The dump of what it was doing points to ${culprit.name}.`
                        : stuck.frame
                            ? ` When it was stopped it was busy in: ${stuck.frame}`
                            : ''),
                steps: culprit
                    ? [
                        `Update ${culprit.name}, or switch it off for a while to see whether the freezes stop.`,
                        'If you ran a big world edit or world generation job at that time, do it in smaller pieces.',
                        'If it happens again without that, ask your host whether the disk or the processor was overloaded.',
                    ]
                    : [
                        'Look at the first lines under "Server thread dump" below: a plugin or mod named there is the one to update or remove.',
                        'If you ran a big world edit or world generation job at that time, do it in smaller pieces.',
                        'If nothing stands out, ask your host whether the disk or the processor was overloaded at that time.',
                    ],
                culprit,
                confidence: 'certain',
                fatal: true,
                actions: culprit && culprit.kind === 'plugin' ? pluginActions(culprit.name, culprit.file) : [],
                hits: [index].concat(stuck.line >= 0 ? [stuck.line] : []),
                after: 3,
            },
        ];
    }
    const slow = scan.find(/The server has not responded for (\d+) seconds! Creating thread dump/);
    if (!slow.length)
        return [];
    const longest = Math.max(...slow.map((hit) => Number(hit.match[1])));
    const stuck = stuckIn(scan.lines, slow[0].index);
    return [
        {
            key: 'long-freeze',
            rule: 'watchdog',
            title: `The server froze for ${longest} seconds`,
            explanation: `The main part of the server stopped answering ${plural(slow.length, 'time')} for ${longest} seconds ` +
                'or more, then went on. Players see this as a long lag spike. If a freeze lasts a minute, the server is stopped.' +
                (stuck.culprit
                    ? ` The dump points to ${stuck.culprit.name}.`
                    : stuck.frame
                        ? ` It was busy in: ${stuck.frame}`
                        : ''),
            steps: [
                stuck.culprit
                    ? `Update ${stuck.culprit.name}, or switch it off for a while to see whether the freezes stop.`
                    : 'Look at the lines under the warning below: a plugin or mod named there is the one to update or remove.',
                'Big world edits, world generation and saving a very large world can also do this.',
            ],
            culprit: stuck.culprit,
            confidence: 'certain',
            fatal: false,
            actions: stuck.culprit && stuck.culprit.kind === 'plugin'
                ? pluginActions(stuck.culprit.name, stuck.culprit.file)
                : [],
            hits: [slow[0].index].concat(stuck.line >= 0 ? [stuck.line] : []),
            after: 2,
        },
    ];
};
// ---------------------------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------------------------
const ticking = (scan) => {
    const report = scan.report;
    const described = report && /^Ticking (block )?entity$/i.exec(report.description || '');
    if (report && described) {
        const block = !!described[1];
        const section = sectionOf(report, block ? /^Block entity being ticked$/i : /^Entity being ticked$/i);
        const details = section ? section.details : {};
        const lineOf = (key) => (section && key in section.detailLines ? [section.detailLines[key]] : []);
        const type = block
            ? (details.Name || details['Block type'] || details.Block || '').replace(/\s*\/\/.*$/, '')
            : (details['Entity Type'] || '').replace(/\s*\(.*$/, '');
        const placeKey = block ? 'Block location' : "Entity's Block location";
        const place = readPosition(details[placeKey]) || readPosition(details["Entity's Exact location"]);
        const level = sectionOf(report, /^Affected level$/i);
        const dimension = level && level.details['Level dimension'] ? describeDimension(level.details['Level dimension']) : null;
        const region = place ? regionOf(place.x, place.z) : null;
        const culprit = report.exceptionLine >= 0 ? blameTrace(scan.lines, report.exceptionLine, 60) : null;
        const what = type || (block ? 'a block' : 'an entity');
        const where = place ? ` at ${place.x}, ${place.y}, ${place.z}` : '';
        const world = dimension ? ` in ${dimension.name}` : '';
        const thing = block ? 'block' : 'entity';
        const modded = scan.lines.slice(0, 400).some((line) => /minecraftforge|neoforge|ModLauncher/i.test(line));
        return [
            {
                key: block ? 'ticking-block-entity' : 'ticking-entity',
                rule: 'ticking',
                title: block
                    ? `A block crashed the server: ${what}${where}`
                    : `An entity crashed the server: ${what}${where}`,
                explanation: `The server crashed while it was updating ${block
                    ? 'a block with its own data (a chest, hopper, machine and the like)'
                    : 'an entity (a mob, an item or another moving thing)'}` +
                    `: ${what}${where}${world}.` +
                    (report.exception ? ` The error: ${report.exception.slice(0, 200).replace(/[.\s]+$/, '')}.` : '') +
                    ` If the ${thing} is saved in the world, the server crashes again each time that place loads.` +
                    (culprit ? ` The error passes through ${culprit.name}.` : ''),
                steps: [
                    'Start the server once more. If it crashes again at the same place, the problem is saved in the world.',
                    'The safest fix is a backup from before the crash (Backups).',
                    region
                        ? `Without a backup, remove the ${thing} with a world editor such as MCA Selector or NBTExplorer. ` +
                            `It is in chunk ${region.chunkX}, ${region.chunkZ}, in the file ${dimension ? `${dimension.folder}/` : ''}${region.file} of the world folder.`
                        : `Without a backup, remove the ${thing} with a world editor such as MCA Selector or NBTExplorer.`,
                    ...(modded
                        ? [
                            `On Forge and NeoForge you can also set ${block ? 'removeErroringBlockEntities' : 'removeErroringEntities'} to true in the server config of the loader: the server then removes it by itself.`,
                        ]
                        : []),
                    ...(culprit ? [`Update ${culprit.name}: it may have made the broken ${thing}.`] : []),
                ],
                culprit,
                confidence: 'certain',
                fatal: true,
                actions: [
                    { kind: 'page', page: 'backups' },
                    { kind: 'page', page: 'worlds' },
                ],
                hits: [report.descriptionLine, report.exceptionLine]
                    .filter((line) => line >= 0)
                    .concat(lineOf(block ? 'Name' : 'Entity Type'), lineOf(placeKey)),
                before: 0,
                after: 2,
            },
        ];
    }
    const hits = scan.find(/(?:ReportedException|Description): Ticking (block )?entity\s*$/i);
    if (!hits.length)
        return [];
    const block = !!hits[0].match[1];
    const thing = block ? 'block' : 'entity';
    return [
        {
            key: block ? 'ticking-block-entity' : 'ticking-entity',
            rule: 'ticking',
            title: block ? 'A block crashed the server' : 'An entity crashed the server',
            explanation: `The server crashed while it was updating ${block
                ? 'a block with its own data (a chest, hopper, machine and the like)'
                : 'an entity (a mob, an item or another moving thing)'}. ` +
                `The crash report in the crash-reports folder says which ${thing} and where. If it is saved in the world, the server crashes again each time that place loads.`,
            steps: [
                'Open the newest crash report in the list of crash files: it names the place.',
                'The safest fix is a backup from before the crash (Backups).',
                `Without a backup, remove the ${thing} with a world editor such as MCA Selector or NBTExplorer.`,
            ],
            confidence: 'certain',
            fatal: true,
            actions: [
                { kind: 'page', page: 'backups' },
                { kind: 'page', page: 'worlds' },
            ],
            hits: hits.map((hit) => hit.index),
            after: 4,
        },
    ];
};
const world = (scan) => {
    const out = [];
    const locked = scan.find(/session\.lock: already locked|The save is being accessed from another location|Failed to (?:check|acquire) (?:session|directory) lock|DirectoryLock\$LockException/);
    if (locked.length) {
        const named = locked
            .map((hit) => /(\S+?)[\\/]session\.lock/.exec(scan.lines[hit.index]))
            .find((match) => !!match);
        const folder = named ? toServerPath(named[1]) : null;
        out.push({
            key: 'world-locked',
            rule: 'world-data',
            title: 'The world is in use by another server process',
            explanation: `The world folder${folder ? ` ${folder.slice(1)}` : ''} is locked (session.lock), so the server refused ` +
                'to open it. Another copy of this server is still running with the same world.',
            steps: [
                'Stop the server. If it does not stop, use Kill on the Console page.',
                'Wait a few seconds, then start it again.',
                'If it still fails, ask your host to look for a server process that was left behind. Do not delete world files while one may be running.',
            ],
            confidence: 'certain',
            fatal: true,
            actions: [{ kind: 'page', page: 'console' }],
            hits: locked.map((hit) => hit.index),
            after: 2,
        });
    }
    const level = scan.find(/Exception reading (\S*level\.dat(?:_old)?)|Failed to load world data from (\S*level\.dat)/);
    if (level.length) {
        const gaveUp = level.some((hit) => !!hit.match[2]) || scan.find(/World files may be corrupted/).length > 0;
        const raw = level[0].match[1] || level[0].match[2];
        const path = toServerPath(raw);
        const folder = path ? path.replace(/\/[^/]*$/, '') : null;
        out.push({
            key: 'level-dat',
            rule: 'world-data',
            title: "The world's main file (level.dat) is damaged",
            explanation: `The server could not read ${path ? path.slice(1) : 'level.dat'}. This file holds the settings, the seed ` +
                'and the time of the world. It usually breaks when the server is killed or the disk fills up while saving.' +
                (gaveUp ? ' The copy the game keeps (level.dat_old) did not load either, so the server stopped.' : ''),
            steps: [
                'Stop the server and make a backup of the world folder as it is now.',
                'In the world folder, rename level.dat to level.dat.broken. Then copy level.dat_old and name the copy level.dat: the game keeps this older copy for exactly this case.',
                'Start the server. If the world still does not load, restore a backup from before the damage.',
            ],
            confidence: 'certain',
            fatal: gaveUp,
            actions: [
                ...(folder ? [{ kind: 'folder', path: folder }] : []),
                { kind: 'page', page: 'backups' },
            ],
            hits: level.map((hit) => hit.index),
            after: 3,
        });
    }
    const chunks = scan.find(/Chunk file at \[?(-?\d+), ?(-?\d+)\]? is (?:missing level data|in the wrong location)|Couldn't load chunk \[?(-?\d+), ?(-?\d+)\]?|Region file (\S+) has (?:truncated header|an? invalid sector)|Chunk \[?-?\d+, ?-?\d+\]? (?:header|stream) is truncated|Corrupt(?:ed)? region ?file|invalid chunk stream version|Failed to (?:read|load) chunk\b/i);
    if (chunks.length) {
        const places = unique(chunks
            .map(({ match }) => match[1] !== undefined
            ? `chunk ${match[1]}, ${match[2]}`
            : match[3] !== undefined
                ? `chunk ${match[3]}, ${match[4]}`
                : match[5]
                    ? `the file ${match[5].replace(/^.*[\\/]/, '')}`
                    : '')
            .filter(Boolean));
        out.push({
            key: 'world-chunks',
            rule: 'world-data',
            title: 'Parts of the world are damaged',
            explanation: `The server reported damaged world data ${plural(chunks.length, 'time')} while loading the world` +
                (places.length ? ` (${listOf(places)})` : '') +
                '. Players near those places may see holes in the world, get moved, or make the server crash.',
            steps: [
                'Make a backup now, before anything else changes.',
                'If you have a backup from before the damage, restoring it is the cleanest fix.',
                'Otherwise delete the damaged chunks with a region editor such as MCA Selector. The game makes them again from the seed; anything built there is lost.',
                'Check the disk space: a full disk, or a server that was killed while saving, is the usual cause.',
            ],
            confidence: 'likely',
            fatal: false,
            actions: [
                { kind: 'page', page: 'backups' },
                { kind: 'page', page: 'worlds' },
            ],
            hits: chunks.map((hit) => hit.index),
            after: 2,
        });
    }
    return out;
};
const disk = (scan) => {
    const hits = scan.find(/No space left on device|There is not enough space on the disk|Disk quota exceeded|exceeding the assigned disk space limit|not enough disk space/i);
    if (!hits.length)
        return [];
    return [
        {
            key: 'disk-full',
            rule: 'disk-full',
            title: 'The disk is full',
            explanation: 'The server could not write to the disk because no space is left. Worlds and player data cannot be ' +
                'saved in this state, and files that were being written may be damaged.',
            steps: [
                'Free some space: remove old backups, old logs and worlds you no longer use (Files and Backups).',
                'Or ask your host for more disk space.',
                'Then start the server and check that the world loads. If it reports damaged chunks, restore a backup.',
            ],
            confidence: 'certain',
            fatal: true,
            actions: [
                { kind: 'page', page: 'files' },
                { kind: 'page', page: 'backups' },
            ],
            hits: hits.map((hit) => hit.index),
            after: 2,
        },
    ];
};
// ---------------------------------------------------------------------------------------------
// Mods (Fabric, Quilt, Forge, NeoForge)
// ---------------------------------------------------------------------------------------------
const MOD_STEPS = [
    'Use the Mods page to add what is missing and to replace versions that do not fit.',
    'Every mod has to be made for your exact Minecraft version and for your mod loader.',
    'Start the server again.',
];
const mods = (scan) => {
    const out = [];
    const base = { rule: 'mods', confidence: 'certain', fatal: true };
    // Fabric and Quilt list what is wrong, and often what to do about it.
    const problems = [];
    const advice = [];
    scan.lines.forEach((line, index) => {
        if (!/^\s*- /.test(line))
            return;
        const text = line.replace(/^\s*- /, '').trim();
        if (/'?Java'? \(java\)|of (?:mod )?'?Java'?\b/i.test(text))
            return;
        if (/^Mod '.+' \(.+\) .+ (requires|is incompatible with|recommends|conflicts with|breaks) /.test(text)) {
            if (/ recommends /.test(text))
                return;
            problems.push({ index, text: text.replace(/!$/, '') });
        }
        else if (/^(Install|Replace|Remove) /.test(text) && advice.length < 6) {
            advice.push(text.replace(/\.$/, ''));
        }
    });
    const header = scan.find(/Incompatible mods? found|Some of your mods are incompatible|Mod resolution (?:encountered an incompatible mod set|failed)/);
    if (problems.length) {
        out.push({
            ...base,
            key: 'mods-incompatible',
            title: 'Some mods are missing something or do not fit together',
            explanation: `The mod loader checked the mods before starting the game and stopped: ${plural(problems.length, 'problem')}. ` + `For example: ${problems[0].text.slice(0, 220)}.`,
            steps: [...advice.map((item) => `The mod loader suggests: ${item}.`), ...MOD_STEPS],
            actions: [{ kind: 'page', page: 'mods' }],
            hits: header
                .slice(0, 1)
                .map((hit) => hit.index)
                .concat(problems.map((item) => item.index)),
            before: 0,
            after: 0,
        });
    }
    // Forge and NeoForge.
    const missing = scan.find(/Mod ID: '([^']+)', Requested by: '([^']+)', Expected range: '([^']*)', Actual version: '([^']*)'/);
    if (missing.length) {
        const first = missing[0].match;
        const absent = /MISSING/i.test(first[4]);
        const heading = scan.find(/Missing or unsupported mandatory dependencies/);
        out.push({
            ...base,
            key: 'mods-incompatible',
            title: 'Some mods are missing something or do not fit together',
            explanation: `The mod loader stopped before the game started: ${plural(missing.length, 'mod')} that other mods need ` +
                `${missing.length === 1 ? 'is' : 'are'} missing or the wrong version. For example: ${first[2]} needs ${first[1]} ` +
                `(version ${first[3]}), ${absent ? 'which is not installed' : `but version ${first[4]} is installed`}.`,
            steps: MOD_STEPS,
            actions: [{ kind: 'page', page: 'mods' }],
            hits: heading
                .slice(0, 1)
                .map((hit) => hit.index)
                .concat(missing.map((hit) => hit.index)),
            before: 0,
            after: 0,
        });
    }
    const twice = scan.find(/Mod ID: '([^']+)' from mod files: (.+)$/);
    const twiceOther = scan.find(/Duplicate mods found|Found duplicate mods|Duplicate (?:mandatory )?mod(?: ID)?:? '?([a-z0-9_-]+)/i);
    if (twice.length || twiceOther.length) {
        const ids = unique(twice.map((hit) => hit.match[1]).concat(twiceOther.map((hit) => hit.match[1]).filter((id) => !!id)));
        out.push({
            ...base,
            key: 'mods-twice',
            title: ids.length ? `The same mod is installed twice: ${listOf(ids)}` : 'The same mod is installed twice',
            explanation: 'Two files in the mods folder contain the same mod, and the mod loader refuses to start with both.' +
                (twice.length ? ` The files: ${twice[0].match[2].trim().slice(0, 200)}.` : ''),
            steps: [
                'Keep one file, usually the newer one, and remove the other on the Mods page.',
                'Start the server again.',
            ],
            actions: [{ kind: 'page', page: 'mods' }],
            hits: twiceOther.concat(twice).map((hit) => hit.index),
            before: 0,
            after: 1,
        });
    }
    const client = scan.find(/Attempted to load class (net\/minecraft\/client\/\S+) for invalid dist DEDICATED_SERVER|Cannot load class (net\.minecraft\.client\.\S+) in environment type SERVER|NoClassDefFoundError: net\/minecraft\/client\//);
    if (client.length) {
        const culprit = blameTrace(scan.lines, client[0].index, 60);
        out.push({
            ...base,
            key: 'mods-client-only',
            title: 'A mod made only for the game client is on the server',
            explanation: 'A mod asked for a part of the game that only exists on a player\u2019s computer (screens, sounds, graphics). ' +
                'A server does not have it, so the server stopped.' +
                (culprit ? ` The lines below point to ${culprit.name}.` : ''),
            steps: [
                culprit
                    ? `Remove ${culprit.name} from the server, or install its server version if it has one.`
                    : 'Look for a mod name in the lines below that start with "at": that mod is the one to remove.',
                'Mods that only change what a player sees or hears (minimaps, shaders, menus, zoom) do not belong on a server.',
                'Start the server again.',
            ],
            culprit: culprit ? { ...culprit, kind: 'mod' } : null,
            actions: [{ kind: 'page', page: 'mods' }],
            hits: client.map((hit) => hit.index),
            after: 6,
        });
    }
    const failed = new Map();
    scan.find(/([^\s[\]:]+(?: [^\s[\]:]+){0,4}) \(([a-z0-9_-]+)\) (?:encountered an error during the \w+ event phase|has failed to load correctly)/).forEach(({ index, match }) => {
        const entry = failed.get(match[2]) || { name: match[1].trim(), id: match[2], hits: [] };
        entry.hits.push(index);
        failed.set(match[2], entry);
    });
    failed.forEach((mod) => {
        const reason = errorAfter(scan.lines, mod.hits[0]);
        out.push({
            ...base,
            key: `mod-failed:${mod.id}`,
            title: `The mod ${mod.name} failed to load`,
            explanation: `${mod.name} (${mod.id}) hit an error while the server was loading its mods, and the server stopped.` +
                (reason ? ` The error: ${reason}` : ''),
            steps: [
                `Install the version of ${mod.name} made for your exact Minecraft version and mod loader.`,
                'Check its page for other mods it needs, and update those too.',
                'If it still fails, remove it and start the server to make sure nothing else is wrong.',
            ],
            culprit: { kind: 'mod', name: mod.name, version: null, file: null },
            actions: [{ kind: 'page', page: 'mods' }],
            hits: mod.hits,
            after: 3,
        });
    });
    const mixins = new Map();
    scan.find(/Mixin apply for mod ([a-z0-9_-]+) failed|MixinApplyError|MixinTransformerError|InvalidMixinException|InvalidInjectionException|MixinPreProcessorException|Critical injection failure|MixinTargetAlreadyLoadedException/).forEach(({ index, match }) => {
        const line = scan.lines[index];
        const from = /from mod ([a-z0-9_-]+)/.exec(line);
        const config = /([a-z0-9_-]+)\.mixins\.json|mixins\.([a-z0-9_-]+)\.json/.exec(line);
        const id = match[1] ||
            (from && from[1] !== 'unknown' ? from[1] : null) ||
            (config ? config[1] || config[2] : null) ||
            '';
        mixins.set(id, (mixins.get(id) || []).concat(index));
    });
    // Lines that name no mod belong to the same failure as the ones that do.
    if (mixins.size > 1 && mixins.has('')) {
        const unnamed = mixins.get('') || [];
        mixins.delete('');
        const firstId = mixins.keys().next().value;
        mixins.set(firstId, (mixins.get(firstId) || []).concat(unnamed));
    }
    mixins.forEach((hits, id) => {
        out.push({
            ...base,
            key: `mixin:${id || 'unknown'}`,
            title: id ? `The mod ${id} could not change the game code` : 'A mod could not change the game code',
            explanation: 'Mods change the game through small patches called mixins. ' +
                `${id ? `A patch of ${id}` : 'One of these patches'} did not fit, so the game could not start. This almost ` +
                'always means the mod was made for another Minecraft version, or two mods change the same code.',
            steps: [
                id
                    ? `Install the version of ${id} made for your exact Minecraft version and mod loader.`
                    : 'Look for a mod name in the lines below (often before ".mixins.json") and install the version made for your Minecraft version.',
                'If it began after you added or updated another mod, remove that one: the two may not work together.',
                'Start the server again.',
            ],
            culprit: id ? { kind: 'mod', name: id, version: null, file: null } : null,
            actions: [{ kind: 'page', page: 'mods' }],
            hits: hits.sort((a, b) => a - b),
            after: 2,
        });
    });
    return out;
};
// ---------------------------------------------------------------------------------------------
// Code and config mistakes
// ---------------------------------------------------------------------------------------------
const stackOverflow = (scan) => {
    const hits = scan.find(/java\.lang\.StackOverflowError/);
    if (!hits.length)
        return [];
    const culprit = blameTrace(scan.lines, hits[0].index, 200);
    const inReport = scan.source.kind === 'crash-report';
    return [
        {
            key: 'stack-overflow',
            rule: 'stack-overflow',
            title: culprit ? `${culprit.name} got stuck in an endless loop` : 'Some code got stuck in an endless loop',
            explanation: 'A piece of code kept calling itself until Java ran out of room for it and stopped it (StackOverflowError). ' +
                'This is a bug in a plugin or mod, or two of them calling each other.' +
                (culprit ? ` The lines below point to ${culprit.name}.` : ''),
            steps: [
                culprit
                    ? `Update ${culprit.name}, or take it out to check whether the error stops.`
                    : 'Look at the lines below that repeat: the plugin or mod named there is the one to update or remove.',
                'If it began after a change (a new plugin, mod or datapack), undo that change.',
                'Send the lines below to the author of that plugin or mod.',
            ],
            culprit,
            confidence: 'likely',
            fatal: inReport,
            actions: culprit
                ? culprit.kind === 'plugin'
                    ? pluginActions(culprit.name, culprit.file)
                    : [{ kind: 'page', page: 'mods' }]
                : [],
            hits: hits.map((hit) => hit.index),
            after: 6,
        },
    ];
};
const CONFIG_FILE = /((?:[\w.@+-]+[\\/])*[\w.@+-]+\.(?:ya?ml|json5?|toml|properties|conf|cfg))(?![\w.])/;
const INSIDE_A_JAR = /plugin\.yml|paper-plugin\.yml|bungee\.yml|fabric\.mod\.json|quilt\.mod\.json|mods\.toml|mixins?\.[\w.-]*json|[\w.-]*\.mixins\.json|pack\.mcmeta/;
const config = (scan) => {
    const found = new Map();
    const add = (index, raw, kind, stops = false, linkable = true) => {
        const path = raw ? toServerPath(raw) : null;
        const label = path ? path.slice(1) : raw || '';
        const id = label.toLowerCase();
        const entry = found.get(id) || { path: linkable ? path : null, label, kind, hits: [], line: '', stops: false };
        entry.hits.push(index);
        entry.stops = entry.stops || stops;
        if (!entry.line) {
            const end = Math.min(scan.lines.length, index + 12);
            for (let at = index; at < end && !entry.line; at++) {
                const place = /line (\d+),? column (\d+)/.exec(scan.lines[at]);
                if (place)
                    entry.line = place[1];
            }
        }
        found.set(id, entry);
    };
    const kindOf = (name) => /\.ya?ml$/i.test(name) ? 'YAML' : /\.json5?$/i.test(name) ? 'JSON' : /\.toml$/i.test(name) ? 'TOML' : 'text';
    const covered = new Set();
    const cover = (index) => {
        const end = entryEnd(scan.lines, index, 30);
        for (let at = entryStart(scan.lines, index); at < end; at++)
            covered.add(at);
    };
    // Lines that name the file outright.
    scan.find(/Could not load (\S+\.ya?ml), please correct your syntax errors/).forEach(({ index, match }) => {
        add(index, match[1], 'YAML', true);
        cover(index);
    });
    scan.find(/Cannot load (\S+\.ya?ml)\b/).forEach(({ index, match }) => {
        if (covered.has(index))
            return;
        add(index, match[1], 'YAML');
        cover(index);
    });
    scan.find(/Failed loading config file (\S+) of type (\w+) for modid ([a-z0-9_-]+)/).forEach(({ index, match }) => {
        // Forge keeps "SERVER" configs inside the world folder, whose name is not in this line.
        const inWorld = match[2] === 'SERVER';
        add(index, inWorld ? match[1] : `config/${match[1]}`, kindOf(match[1]), true, !inWorld);
        cover(index);
    });
    // A parser error: look for the file on the same entry.
    scan.find(/InvalidConfigurationException|org\.yaml\.snakeyaml\.|while (?:parsing|scanning) an? [a-z -]+|mapping values are not allowed here|JsonSyntaxException|MalformedJsonException|JsonParseException|com\.electronwill\.nightconfig\.core\.io\.ParsingException|ConfigurateException|TomlParseException/).forEach(({ index }) => {
        if (covered.has(index))
            return;
        const start = entryStart(scan.lines, index);
        const end = entryEnd(scan.lines, start, 30);
        const kind = /Json/.test(scan.lines[index])
            ? 'JSON'
            : /nightconfig|Toml/.test(scan.lines[index])
                ? 'TOML'
                : 'YAML';
        let file = null;
        for (let at = start; at < end && !file; at++) {
            const line = scan.lines[at].replace(/\(\w+\.java:\d+\)/g, '');
            if (INSIDE_A_JAR.test(line))
                continue;
            const match = CONFIG_FILE.exec(line);
            if (match && !/^(?:[a-z]+\.){2,}/.test(match[1]))
                file = match[1];
        }
        // "[Shop] Could not read config.yml": a bare name from a plugin is a file in that plugin's folder.
        const owner = speaker(scan.lines[start]);
        if (file && owner && !/[\\/]/.test(file))
            file = `plugins/${owner}/${file}`;
        if (scan.lines.slice(start, end).some((line) => /InvalidDescriptionException|Invalid plugin\.yml/.test(line)))
            return;
        add(index, file, file ? kindOf(file) : kind);
        cover(index);
    });
    return Array.from(found.values()).map((item) => {
        const name = item.label || 'a config file';
        const near = item.line ? ` The mistake is near line ${item.line}.` : '';
        return {
            key: `config:${item.label.toLowerCase() || 'unknown'}`,
            rule: 'config',
            title: item.label ? `The file ${name} has a mistake in it` : 'A config file has a mistake in it',
            explanation: `The server could not read ${name} because its text is not valid ${item.kind}.${near} ` +
                (item.stops
                    ? 'The server does not start until the file is right.'
                    : 'Until it is fixed, default settings are used or that part does not start.'),
            steps: [
                item.label
                    ? `Open ${name}${item.line ? ` and look at line ${item.line} and the line above it` : ''}.`
                    : 'Find the file in the lines below: it is usually named just before or after the error.',
                item.kind === 'JSON'
                    ? 'In JSON every name and every text is in double quotes, items are separated by commas, and there is no comma after the last item.'
                    : item.kind === 'TOML'
                        ? 'In TOML every setting is "name = value" on its own line, and text values are in quotes.'
                        : 'In YAML spaces matter: never use tabs, give settings of the same level the same indent, and put text that contains a colon or a quote mark in quotes.',
                'Save the file and restart the server.',
                'If you cannot find the mistake, rename the file: a fresh one with default settings is written at the next start, and yours is kept.',
            ],
            confidence: (item.label ? 'certain' : 'likely'),
            fatal: item.stops,
            actions: item.path ? [{ kind: 'edit', path: item.path }] : [],
            hits: item.hits,
            after: 7,
        };
    });
};
// ---------------------------------------------------------------------------------------------
// A log that just stops
// ---------------------------------------------------------------------------------------------
const SHUTDOWN = /Stopping (?:the )?server|Stopping!|Closing Server|Saving (?:worlds|players|chunks)|All (?:dimensions|chunks) are saved|Shutting down|Server stopped|goodbye/i;
const endedAbruptly = (scan) => {
    if (scan.source.kind !== 'log' || !scan.source.finished)
        return [];
    const count = scan.lines.length;
    if (count < 5)
        return [];
    const from = Math.max(0, count - 120);
    for (let at = from; at < count; at++) {
        const line = scan.lines[at];
        if (SHUTDOWN.test(line))
            return [];
        // An error near the end is something to show as it is, not to explain away as "killed".
        const level = parseLogLine(line).level;
        if (level === 'ERROR' || level === 'FATAL' || level === 'SEVERE' || /Exception|crash report/i.test(line))
            return [];
    }
    return [
        {
            key: 'ended-abruptly',
            rule: 'ended-abruptly',
            title: 'The server stopped without shutting down',
            explanation: `${scan.source.name} just ends: there is no line about stopping or saving, and no error. That is what ` +
                'a server looks like that was killed: it ran out of memory, the host or the Kill button stopped it, or the machine went down.',
            steps: [
                'Watch the memory on the Console page: if it climbs to the limit before the server dies, it needs more memory or fewer plugins and mods.',
                'If you did not use Kill yourself, ask your host whether the server or the machine was stopped at that time.',
            ],
            confidence: 'possible',
            fatal: true,
            actions: [{ kind: 'page', page: 'console' }],
            hits: [count - 1],
            before: 2,
            after: 0,
        },
    ];
};
// ---------------------------------------------------------------------------------------------
// The engine
// ---------------------------------------------------------------------------------------------
// In the order findings are listed when they are equally sure.
const RULES = [
    killed,
    memory,
    jvmCrash,
    java,
    serverJar,
    eula,
    port,
    disk,
    watchdog,
    ticking,
    world,
    mods,
    stackOverflow,
    pluginLoad,
    pluginError,
    config,
    endedAbruptly,
];
/** Ids of all rules, for the tests and the page's icons. */
export const RULE_IDS = [
    'process-killed',
    'out-of-memory',
    'jvm-crash',
    'java-version',
    'server-jar',
    'eula',
    'port-in-use',
    'disk-full',
    'watchdog',
    'ticking',
    'world-data',
    'mods',
    'stack-overflow',
    'plugin-load',
    'plugin-error',
    'config',
    'ended-abruptly',
];
const scanned = new WeakMap();
/**
 * Runs every rule over one source. The result is remembered for the source object, so asking again costs
 * nothing. A rule that throws on strange input is skipped; the others still run.
 */
export const scanSource = (source) => {
    const known = scanned.get(source);
    if (known)
        return known;
    const lines = source.lines.map((line) => (isChat(line) ? '' : line));
    const scan = {
        source,
        lines,
        find: (pattern) => {
            const hits = [];
            for (let index = 0; index < lines.length; index++) {
                const match = pattern.exec(lines[index]);
                if (match)
                    hits.push({ index, match });
            }
            return hits;
        },
        report: source.kind === 'crash-report' && isCrashReport(lines) ? parseCrashReport(lines) : null,
    };
    const out = [];
    RULES.forEach((rule) => {
        let findings = [];
        try {
            findings = rule(scan);
        }
        catch (error) {
            findings = [];
        }
        findings.forEach((finding) => {
            out.push({
                key: finding.key,
                rule: finding.rule,
                title: finding.title,
                explanation: finding.explanation,
                steps: finding.steps,
                culprit: finding.culprit || null,
                confidence: finding.confidence,
                fatal: finding.fatal,
                evidence: excerptsOf(source, finding.hits, { before: finding.before, after: finding.after }),
                actions: finding.actions || [],
                at: source.at,
            });
        });
    });
    scanned.set(source, out);
    return out;
};
const AUTHORITY = ['crash-report', 'jvm-crash', 'log', 'console'];
const SURE = { certain: 3, likely: 2, possible: 1 };
const MAX_EVIDENCE = 4;
const sameAction = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/**
 * The diagnoses for a set of sources: every rule over every source, findings about the same thing joined into
 * one (the most detailed source gives the words, the others add their lines), ordered by how sure they are.
 * Among equally sure ones, those that stop the server come first. An empty list means no rule matched.
 */
export const diagnose = (sources) => {
    const ordered = sources
        .map((source, index) => ({ source, index }))
        .sort((a, b) => AUTHORITY.indexOf(a.source.kind) - AUTHORITY.indexOf(b.source.kind) || a.index - b.index);
    const joined = new Map();
    ordered.forEach(({ source }) => {
        scanSource(source).forEach((found) => {
            const known = joined.get(found.key);
            if (!known) {
                joined.set(found.key, { ...found, evidence: found.evidence.slice(), actions: found.actions.slice() });
                return;
            }
            known.evidence = known.evidence.concat(found.evidence).slice(0, MAX_EVIDENCE);
            if (SURE[found.confidence] > SURE[known.confidence])
                known.confidence = found.confidence;
            known.fatal = known.fatal || found.fatal;
            if (found.at !== null && (known.at === null || found.at > known.at))
                known.at = found.at;
            if (found.culprit && (!known.culprit || (!known.culprit.file && found.culprit.file))) {
                known.culprit = {
                    ...found.culprit,
                    version: found.culprit.version || (known.culprit && known.culprit.version),
                };
            }
            found.actions.forEach((action) => {
                if (!known.actions.some((other) => sameAction(other, action)))
                    known.actions.push(action);
            });
        });
    });
    let all = Array.from(joined.values());
    // "The log just stops" is only worth saying when nothing else explains the stop.
    if (all.some((item) => item.fatal && item.key !== 'ended-abruptly')) {
        all = all.filter((item) => item.key !== 'ended-abruptly');
    }
    return all
        .map((item, index) => ({ item, index }))
        .sort((a, b) => SURE[b.item.confidence] - SURE[a.item.confidence] ||
        Number(b.item.fatal) - Number(a.item.fatal) ||
        a.index - b.index)
        .map(({ item }) => item);
};
const ERROR_LINE = /^(?:Exception in thread|Error: |Error occurred during initialization)/;
const DAEMON_LINE = /Detected server process in a crashed state|Exit code: -?\d+|Out of memory: (?:true|false)/;
/**
 * The error lines of the sources as they are, without a diagnosis: the head of a crash report or Java crash
 * file, and the last error entries of a log or the console. Used when no rule matched, so the page can show
 * what is there instead of inventing a cause.
 */
export const lastErrors = (sources) => {
    const result = { count: 0, excerpts: [] };
    sources
        .map((source, index) => ({ source, index }))
        .sort((a, b) => AUTHORITY.indexOf(a.source.kind) - AUTHORITY.indexOf(b.source.kind) || a.index - b.index)
        .forEach(({ source }) => {
        if (source.kind === 'crash-report' && isCrashReport(source.lines)) {
            const report = parseCrashReport(source.lines);
            const hits = [report.descriptionLine, report.exceptionLine].filter((line) => line >= 0);
            result.count += 1;
            result.excerpts.push(...excerptsOf(source, hits, { before: 0, after: 8, max: 1 }));
            return;
        }
        if (source.kind === 'jvm-crash') {
            const crash = parseJvmCrash(source.lines);
            const hits = [crash.memoryLine, crash.signalLine, crash.frameLine].filter((line) => line >= 0);
            result.count += 1;
            result.excerpts.push(...excerptsOf(source, hits.length ? hits : [0], { before: 1, after: 2, max: 2 }));
            return;
        }
        const errors = [];
        source.lines.forEach((line, index) => {
            if (isChat(line))
                return;
            const level = parseLogLine(line).level;
            if (level === 'ERROR' || level === 'FATAL' || level === 'SEVERE')
                errors.push(index);
            else if (level === null && (ERROR_LINE.test(line) || DAEMON_LINE.test(line)))
                errors.push(index);
        });
        result.count += errors.length;
        result.excerpts.push(...excerptsOf(source, errors.slice(-4), { before: 0, after: 4, max: 4 }).slice(-2));
    });
    result.excerpts = result.excerpts.slice(0, 4);
    return result;
};
