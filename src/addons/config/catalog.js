// The settings catalogue of this page: lib/properties.ts plus the server defaults, units, more options, checks
// and advice. What an option does on the server's own Minecraft version is decided here too.
const ArchiveIcon = 'archive';
const ChipIcon = 'cpu';
const CodeIcon = 'terminal-2';
const CollectionIcon = 'stack-2';
const GlobeIcon = 'world';
const LightningBoltIcon = 'bolt';
const PhotographIcon = 'photo';
const PuzzleIcon = 'puzzle';
const ShieldCheckIcon = 'lock';
const WifiIcon = 'cloud';
import { groups, isSecret } from '../lib/properties.js';
const DEFAULTS = {
    'accepts-transfers': 'false',
    'allow-flight': 'false',
    'allow-nether': 'true',
    'allowed-connection-ids': '',
    'broadcast-console-to-ops': 'true',
    'broadcast-rcon-to-ops': 'true',
    'bug-report-link': '',
    'chat-spam-threshold-seconds': '10',
    'command-spam-threshold-seconds': '10',
    difficulty: 'easy',
    'enable-code-of-conduct': 'false',
    'enable-command-block': 'false',
    'enable-jmx-monitoring': 'false',
    'enable-legacy-status': 'true',
    'enable-query': 'false',
    'enable-rcon': 'false',
    'enable-status': 'true',
    'enforce-secure-profile': 'true',
    'enforce-whitelist': 'false',
    'entity-broadcast-range-percentage': '100',
    'force-gamemode': 'false',
    'function-permission-level': '2',
    gamemode: 'survival',
    'generate-structures': 'true',
    'generator-settings': '{}',
    hardcore: 'false',
    'hide-online-players': 'false',
    'initial-disabled-packs': '',
    'initial-enabled-packs': 'vanilla',
    'level-name': 'world',
    'level-seed': '',
    'level-type': 'minecraft:normal',
    'log-ips': 'true',
    'max-chained-neighbor-updates': '1000000',
    'max-players': '20',
    'max-tick-time': '60000',
    'max-world-size': '29999984',
    motd: 'A Minecraft Server',
    'network-compression-threshold': '256',
    'online-mode': 'true',
    'op-permission-level': '4',
    'pause-when-empty-seconds': '60',
    'player-idle-timeout': '0',
    'prevent-proxy-connections': 'false',
    pvp: 'true',
    'query.port': '25565',
    'rate-limit': '0',
    'rcon.password': '',
    'rcon.port': '25575',
    'region-file-compression': 'deflate',
    'require-resource-pack': 'false',
    'resource-pack': '',
    'resource-pack-id': '',
    'resource-pack-prompt': '',
    'resource-pack-sha1': '',
    'simulation-distance': '10',
    'spawn-monsters': 'true',
    'spawn-protection': '16',
    'sync-chunk-writes': 'true',
    'use-native-transport': 'true',
    'view-distance': '10',
    'white-list': 'false',
};
const UNITS = {
    'max-players': 'players',
    'spawn-protection': 'blocks',
    'player-idle-timeout': 'minutes',
    'max-world-size': 'blocks',
    'view-distance': 'chunks',
    'simulation-distance': 'chunks',
    'entity-broadcast-range-percentage': '%',
    'network-compression-threshold': 'bytes',
    'max-tick-time': 'ms',
    'rate-limit': 'packets/s',
    'pause-when-empty-seconds': 'seconds',
    'chat-spam-threshold-seconds': 'seconds',
    'command-spam-threshold-seconds': 'seconds',
};
/** Removed from server.properties in favour of game rules in Minecraft 1.21.9. */
const RETIRED = ['allow-nether', 'enable-command-block', 'pvp', 'spawn-monsters'];
const RETIRED_IN = '1.21.9';
const LEVEL_TYPES = [
    ['minecraft:normal', 'Normal'],
    ['minecraft:flat', 'Superflat'],
    ['minecraft:large_biomes', 'Large biomes'],
    ['minecraft:amplified', 'Amplified'],
    ['minecraft:single_biome_surface', 'Single biome'],
];
const extra = (key, label, help, kind = 'text', more = {}) => ({ key, label, help, kind, ...more });
const EXTRA = {
    Access: [
        extra('prevent-proxy-connections', 'Block proxy logins', 'Kick players whose connection comes from a different network than their login did.', 'bool'),
        extra('accepts-transfers', 'Accept transfers', 'Let other servers send their players here with the transfer command.', 'bool'),
        extra('log-ips', 'Log player addresses', 'Write player IP addresses to the console and log files.', 'bool'),
        extra('function-permission-level', 'Function level', 'Permission level data pack functions run with, from 1 to 4.', 'number', { min: 1, max: 4 }),
        extra('enable-code-of-conduct', 'Code of conduct', 'Show the text files of the codeofconduct folder to players before they join.', 'bool', { since: '1.21.9' }),
        extra('chat-spam-threshold-seconds', 'Chat spam limit', 'How much quick chatting gets a player kicked. 0 turns it off.', 'number', { min: 0, max: 100000, since: '26.2' }),
        extra('command-spam-threshold-seconds', 'Command spam limit', 'How many quick commands get a player kicked. 0 turns it off.', 'number', { min: 0, max: 100000, since: '26.2' }),
        extra('allowed-connection-ids', 'Connection ids', 'Comma separated ids a server address must start with. Everyone else is refused. Empty allows all.', 'text', { since: '26.4' }),
    ],
    World: [
        extra('generator-settings', 'Generator settings', 'JSON for the world generator, for example the layers of a superflat world. Only used for new worlds.'),
        extra('initial-enabled-packs', 'Data packs at creation', 'Comma separated data packs that are on when a new world is created.'),
        extra('initial-disabled-packs', 'Data packs left off', 'Comma separated data packs that stay off when a new world is created.'),
    ],
    Performance: [
        extra('pause-when-empty-seconds', 'Pause when empty', 'Seconds without players before the server pauses itself. -1 never pauses.', 'number', { min: -1, max: 2147483647 }),
        extra('region-file-compression', 'World compression', 'How chunks are packed on disk. LZ4 is faster, Deflate is smaller. Old chunks change when they are saved.', 'select', {
            options: [
                ['deflate', 'Deflate'],
                ['lz4', 'LZ4'],
                ['none', 'None'],
            ],
        }),
        extra('max-chained-neighbor-updates', 'Chained block updates', 'How many block updates may follow from one change before the rest is skipped. -1 removes the limit.', 'number', { min: -1, max: 2147483647 }),
        extra('use-native-transport', 'Native networking', 'Use the faster network code of Linux. Turn off only to track down a problem.', 'bool'),
    ],
    'Resource pack': [
        extra('resource-pack-id', 'Resource pack id', 'Optional UUID that identifies the pack. Leave it empty if unsure.'),
    ],
    Network: [
        extra('enable-legacy-status', 'Answer old clients', 'Show the server as online to game versions before 1.7.', 'bool', { since: '26.4' }),
        extra('bug-report-link', 'Bug report link', 'Address behind the "Report bugs" button players see in the pause menu.'),
    ],
    'Remote access': [
        extra('enable-rcon', 'RCON', 'Let other programs send console commands over the network. The connection is not encrypted.', 'bool'),
        extra('rcon.password', 'RCON password', 'RCON stays off while this is empty. Use a long random one.'),
        extra('rcon.port', 'RCON port', 'TCP port for RCON. It needs its own allocation to be reachable.', 'number', {
            min: 1,
            max: 65535,
        }),
        extra('broadcast-rcon-to-ops', 'Show RCON output', 'Send the output of RCON commands to operators who are online.', 'bool'),
        extra('broadcast-console-to-ops', 'Show console output', 'Send the output of console commands to operators who are online.', 'bool'),
        extra('enable-jmx-monitoring', 'JMX monitoring', 'Expose tick times to Java monitoring tools. Needs extra startup flags.', 'bool'),
    ],
};
const ICONS = {
    Gameplay: PuzzleIcon,
    Access: ShieldCheckIcon,
    World: GlobeIcon,
    Performance: LightningBoltIcon,
    'Resource pack': PhotographIcon,
    Network: WifiIcon,
    'Remote access': CodeIcon,
    Other: CollectionIcon,
};
/** Compares version numbers such as "1.21.9" and "26.2". Negative when a is older. Suffixes are ignored. */
export const compareVersions = (a, b) => {
    const left = a.split('.').map((part) => parseInt(part, 10) || 0);
    const right = b.split('.').map((part) => parseInt(part, 10) || 0);
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
        const difference = (left[i] || 0) - (right[i] || 0);
        if (difference)
            return difference;
    }
    return 0;
};
/** The value the server uses when a key is missing, or undefined when we do not know. */
export const defaultOf = (key, version) => {
    if (key === 'white-list' && version && compareVersions(version, '26.3') >= 0)
        return 'true';
    return Object.prototype.hasOwnProperty.call(DEFAULTS, key) ? DEFAULTS[key] : undefined;
};
/**
 * The sections of the settings tab for one server: every catalogue option, then "Other" with whatever else is in
 * the file. Options from our additions that this version does not know are left out unless the file has them.
 */
export const buildSections = (keysInFile, version) => {
    const inFile = new Set(keysInFile);
    const seen = new Set();
    const finish = (item) => {
        seen.add(item.key);
        const retired = RETIRED.includes(item.key) && version !== null && compareVersions(version, RETIRED_IN) >= 0;
        const more = item.key === 'level-type' ? { kind: 'select', options: LEVEL_TYPES } : {};
        return { ...item, ...more, fallback: defaultOf(item.key, version), unit: UNITS[item.key], retired };
    };
    const titles = [...groups.map((group) => group.title), 'Remote access'];
    const sections = titles.map((title) => {
        const group = groups.find((item) => item.title === title);
        const additions = (EXTRA[title] || []).filter((item) => inFile.has(item.key) || !item.since || (version !== null && compareVersions(version, item.since) >= 0));
        return {
            id: title.toLowerCase().replace(/[^a-z]+/g, '-'),
            title,
            icon: ICONS[title] || ChipIcon,
            items: [...(group ? group.items : []), ...additions].map(finish),
        };
    });
    const other = keysInFile
        .filter((key) => key && !seen.has(key))
        .sort()
        .map((key) => ({ key, label: key, help: '', kind: 'text', unknown: true }));
    if (other.length)
        sections.push({ id: 'other', title: 'Other', icon: ICONS.Other || ArchiveIcon, items: other });
    return sections;
};
/** Why the server would not accept this value, in words for the user; null when it is fine. */
export const checkValue = (setting, value) => {
    if (setting.kind === 'number') {
        if (!/^-?\d{1,19}$/.test(value.trim()))
            return 'Enter a whole number.';
        const number = Number(value);
        const { min, max } = setting;
        if (min !== undefined && max !== undefined && (number < min || number > max)) {
            return max > 1e9 ? `Enter ${min} or more.` : `Enter a number from ${min} to ${max}.`;
        }
        return null;
    }
    if (setting.kind === 'bool')
        return /^(true|false)$/i.test(value.trim()) ? null : 'Write true or false.';
    if (setting.key === 'level-name')
        return value.trim() ? null : 'The world needs a folder name.';
    if (!value)
        return null;
    if (setting.key === 'resource-pack' || setting.key === 'bug-report-link') {
        return /^https?:\/\/\S+$/i.test(value) ? null : 'Enter a full link that starts with https://';
    }
    if (setting.key === 'resource-pack-sha1') {
        return /^[0-9a-f]{40}$/i.test(value) ? null : 'A SHA-1 checksum has 40 characters, 0 to 9 and a to f.';
    }
    if (setting.key === 'resource-pack-id') {
        return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? null : 'This is not a valid UUID.';
    }
    return null;
};
/** A word of warning about a valid value that often causes trouble; null when there is nothing to say. */
export const adviceFor = (key, get) => {
    switch (key) {
        case 'online-mode':
            return get(key) === 'false'
                ? 'Anyone can join under any name, operators included, unless a proxy checks accounts.'
                : null;
        case 'view-distance':
            return Number(get(key)) > 12 ? 'Above 12 chunks, memory and CPU use grow quickly with every player.' : null;
        case 'simulation-distance':
            return Number(get(key)) > Number(get('view-distance'))
                ? 'Higher than the view distance, so players cannot see everything that keeps running.'
                : null;
        case 'enable-rcon':
            return get(key) === 'true' && !get('rcon.password')
                ? 'RCON will not start until a password is set below.'
                : null;
        case 'enforce-whitelist':
            return get(key) === 'true' && get('white-list') === 'false'
                ? 'Does nothing while the whitelist is off.'
                : null;
        case 'require-resource-pack':
            return get(key) === 'true' && !get('resource-pack') ? 'Does nothing without a resource pack link.' : null;
        case 'enable-status':
            return get(key) === 'false' ? 'The server looks offline in every server list.' : null;
        case 'max-tick-time':
            return get(key) === '-1' ? 'A server that freezes no longer stops itself.' : null;
        default:
            return null;
    }
};
/** A value in words, for summaries: "On", "Hard", "10 chunks", "Empty". Secrets are never shown. */
export const describeValue = (setting, value) => {
    if (value === null)
        return 'Not set';
    if (value === '')
        return 'Empty';
    if (isSecret(setting.key))
        return '\u2022\u2022\u2022\u2022\u2022\u2022';
    if (setting.kind === 'bool')
        return value === 'true' ? 'On' : value === 'false' ? 'Off' : value;
    const option = setting.options && setting.options.find(([name]) => name === value);
    if (option)
        return option[1];
    return setting.unit ? `${value} ${setting.unit}` : value;
};
