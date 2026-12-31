// server.properties is a list of "key=value" lines. Values are kept exactly as written
// (including escapes such as \u00A7) so saving never changes a line the user did not edit.
export const parseProperties = (text) => text.split(/\r?\n/).map((raw) => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!'))
        return { raw };
    const at = raw.indexOf('=');
    if (at === -1)
        return { raw };
    return { raw, key: raw.slice(0, at).trim(), value: raw.slice(at + 1) };
});
export const toMap = (lines) => {
    const map = {};
    lines.forEach((line) => {
        if (line.key !== undefined)
            map[line.key] = line.value || '';
    });
    return map;
};
/**
 * Writes the file back, changing only the given keys. Keys not in the file are appended. When a key appears
 * more than once the last occurrence is changed, because that is the one the server uses.
 */
export const serializeProperties = (lines, changes) => {
    const pending = { ...changes };
    const last = {};
    lines.forEach((line, index) => {
        if (line.key !== undefined)
            last[line.key] = index;
    });
    const out = lines.map((line, index) => {
        if (line.key !== undefined && line.key in pending && last[line.key] === index) {
            const value = pending[line.key];
            delete pending[line.key];
            return `${line.key}=${value}`;
        }
        return line.raw;
    });
    const extra = Object.keys(pending).map((key) => `${key}=${pending[key]}`);
    if (!extra.length)
        return out.join('\n');
    while (out.length && out[out.length - 1].trim() === '')
        out.pop();
    return [...out, ...extra, ''].join('\n');
};
const def = (key, label, help, kind = 'text', extra = {}) => ({ key, label, help, kind, ...extra });
export const groups = [
    {
        title: 'Gameplay',
        items: [
            def('motd', 'Message of the day', 'The line players see under the server name in their server list.'),
            def('max-players', 'Player slots', 'How many players can be online at once.', 'number', {
                min: 1,
                max: 100000,
            }),
            def('gamemode', 'Default game mode', 'The mode new players start in.', 'select', {
                options: [
                    ['survival', 'Survival'],
                    ['creative', 'Creative'],
                    ['adventure', 'Adventure'],
                    ['spectator', 'Spectator'],
                ],
            }),
            def('force-gamemode', 'Force game mode', 'Put every player back into the default game mode when they join.', 'bool'),
            def('difficulty', 'Difficulty', 'How dangerous mobs and hunger are.', 'select', {
                options: [
                    ['peaceful', 'Peaceful'],
                    ['easy', 'Easy'],
                    ['normal', 'Normal'],
                    ['hard', 'Hard'],
                ],
            }),
            def('hardcore', 'Hardcore', 'Players who die are moved to spectator mode.', 'bool'),
            def('pvp', 'Player versus player', 'Allow players to damage each other.', 'bool'),
            def('allow-flight', 'Allow flight', 'Do not kick survival players who fly, for example with a mod or plugin.', 'bool'),
            def('enable-command-block', 'Command blocks', 'Let command blocks run commands.', 'bool'),
            def('spawn-protection', 'Spawn protection', 'Blocks around spawn that only operators can change. 0 turns it off.', 'number', { min: 0, max: 512 }),
            def('player-idle-timeout', 'Idle kick', 'Minutes before an idle player is kicked. 0 means never.', 'number', { min: 0, max: 100000 }),
        ],
    },
    {
        title: 'Access',
        items: [
            def('online-mode', 'Online mode', 'Check every player against Mojang accounts. Turn off only behind a proxy you trust.', 'bool'),
            def('white-list', 'Whitelist', 'Only players on the whitelist can join.', 'bool'),
            def('enforce-whitelist', 'Enforce whitelist', 'Kick online players who are not whitelisted when the list is reloaded.', 'bool'),
            def('enforce-secure-profile', 'Require signed chat', 'Only let players with a Mojang-signed key join.', 'bool'),
            def('op-permission-level', 'Operator level', 'Permission level given by /op, from 1 to 4.', 'number', {
                min: 1,
                max: 4,
            }),
            def('hide-online-players', 'Hide player list', 'Do not send the list of online players in the server status.', 'bool'),
            def('enable-status', 'Show in server list', 'Answer status requests so the server shows as online.', 'bool'),
        ],
    },
    {
        title: 'World',
        items: [
            def('level-name', 'World folder', 'The folder the main world is loaded from.'),
            def('level-seed', 'World seed', 'Seed used when a new world is created. Has no effect on a world that already exists.'),
            def('level-type', 'World type', 'Generator for a new world, for example minecraft:normal or minecraft:flat.'),
            def('generate-structures', 'Generate structures', 'Create villages, temples and other structures in new chunks.', 'bool'),
            def('allow-nether', 'Nether', 'Let players travel to the Nether.', 'bool'),
            def('spawn-monsters', 'Spawn monsters', 'Let hostile mobs spawn.', 'bool'),
            def('max-world-size', 'World border limit', 'Largest radius the world border can have, in blocks.', 'number', { min: 1, max: 29999984 }),
        ],
    },
    {
        title: 'Performance',
        items: [
            def('view-distance', 'View distance', 'Chunks sent to each player in every direction. Lower values use less memory and CPU.', 'number', { min: 2, max: 32 }),
            def('simulation-distance', 'Simulation distance', 'Chunks around each player where mobs, crops and redstone keep running.', 'number', { min: 2, max: 32 }),
            def('entity-broadcast-range-percentage', 'Entity range', 'How far away entities are shown, as a percentage of the default.', 'number', { min: 10, max: 1000 }),
            def('network-compression-threshold', 'Compression threshold', 'Packets larger than this many bytes are compressed. -1 turns compression off.', 'number', { min: -1, max: 65535 }),
            def('max-tick-time', 'Watchdog time', 'Milliseconds one tick may take before the server stops itself. -1 turns the watchdog off.', 'number', { min: -1, max: 9007199254740991 }),
            def('sync-chunk-writes', 'Synchronous chunk writes', 'Safer saving at the cost of some speed.', 'bool'),
        ],
    },
    {
        title: 'Resource pack',
        items: [
            def('resource-pack', 'Resource pack link', 'Direct download link to a resource pack players are offered.'),
            def('resource-pack-sha1', 'Resource pack SHA-1', 'Checksum of the pack, so players only download it again when it changes.'),
            def('require-resource-pack', 'Require the pack', 'Disconnect players who decline the resource pack.', 'bool'),
            def('resource-pack-prompt', 'Pack prompt', 'Message shown when players are asked to accept the pack.'),
        ],
    },
    {
        title: 'Network',
        items: [
            def('server-port', 'Server port', 'Set by the panel from the server allocation.', 'number', {
                managed: true,
            }),
            def('server-ip', 'Bind address', 'Set by the panel.', 'text', { managed: true }),
            def('enable-query', 'Query', 'Answer GameSpy4 queries, used by some server lists.', 'bool'),
            def('query.port', 'Query port', 'UDP port for query.', 'number', { min: 1, max: 65535 }),
            def('rate-limit', 'Packet rate limit', 'Packets per second a player may send before being kicked. 0 turns it off.', 'number', { min: 0, max: 100000 }),
        ],
    },
];
export const knownKeys = new Set(groups.reduce((all, group) => [...all, ...group.items.map((i) => i.key)], []));
/** Keys whose value should not be shown in plain text. */
export const isSecret = (key) => /password|secret|token/i.test(key);
