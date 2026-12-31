// The settings check of the Lag Analyzer: a fixed table of settings with a well-known effect on lag,
// each with the range that is fine and what to say when the value is outside it.
//
// The table is deliberately careful. A value is only reported when it costs more than the software's own
// default, or when the default itself can be improved without players losing anything worth mentioning.
// Lowering a default that changes how the game plays (simulation distance, mob limits) is the owner's call:
// such a setting is left alone while it is at its default or below.
import { parseProperties, serializeProperties, toMap } from '../lib/properties.js';
import { findYamlScalar, setYamlScalar } from './yamlLine.js';
/** Where each file lives in the server folder. */
export const FILE_PATHS = {
    properties: '/server.properties',
    spigot: '/spigot.yml',
    bukkit: '/bukkit.yml',
    paper: '/config/paper-world-defaults.yml',
    paperLegacy: '/paper.yml',
    pufferfish: '/pufferfish.yml',
    purpur: '/purpur.yml',
};
/** The file name as the owner knows it, e.g. "config/paper-world-defaults.yml". */
export const fileName = (file) => FILE_PATHS[file].slice(1);
const int = (value) => (/^-?\d{1,9}$/.test(value) ? Number(value) : null);
const decimal = (value) => (/^-?\d{1,9}(\.\d{1,6})?$/.test(value) ? Number(value) : null);
const bool = (value) => (/^(true|false)$/i.test(value) ? /^true$/i.test(value) : null);
const isDefaultWord = (value) => value.toLowerCase() === 'default';
const isNegative = (value) => {
    const number = int(value);
    return number === null || number < 0;
};
const WORLD = ['world-settings', 'default'];
/** "25 minutes" or "90 seconds" for a number of game ticks (20 per second). */
const ticksAsTime = (ticks) => {
    const seconds = Math.round(ticks / 20);
    if (seconds < 120)
        return `${seconds} second${seconds === 1 ? '' : 's'}`;
    const minutes = Math.round(seconds / 60);
    return `${minutes} minutes`;
};
/** A range around players inside which a kind of mob stays fully active (spigot.yml). */
const activationRange = (kind, label, things, normal) => ({
    id: `activation-${kind}`,
    label: `Activation range: ${label}`,
    sources: [{ file: 'spigot', path: [...WORLD, 'entity-activation-range', kind] }],
    judge: (value) => {
        const range = int(value);
        if (range === null || (range > 0 && range <= normal))
            return null;
        const Things = things.charAt(0).toUpperCase() + things.slice(1);
        return {
            impact: 'medium',
            set: String(normal),
            why: range <= 0
                ? `0 switches this saving off: ${things} stay fully active in every loaded chunk, however far they are from players.`
                : `${Things} stay fully active up to ${range} blocks from a player. Beyond the range they only move and think now and then, which saves a lot of tick time.`,
            notice: `${Things} more than ${normal} blocks from every player move and grow more slowly.`,
        };
    },
});
/** A switch that should be on. */
const shouldBeOn = (id, label, sources, advice) => ({
    id,
    label,
    sources,
    judge: (value) => (bool(value) === false ? { ...advice, set: 'true' } : null),
});
/** A number that should not be above the normal value. */
const notAbove = (id, label, sources, normal, advice) => ({
    id,
    label,
    sources,
    judge: (value) => {
        const number = int(value);
        return number === null || number <= normal ? null : { ...advice(number), set: String(normal) };
    },
});
/**
 * The table. Every entry names the file and key, the range that is fine and the words for a value outside it.
 * Order matters only among findings of the same impact.
 */
const RULES = [
    notAbove('view-distance', 'View distance', [
        { file: 'spigot', path: [...WORLD, 'view-distance'], inherits: isDefaultWord },
        { file: 'properties', path: ['view-distance'] },
    ], 10, (chunks) => ({
        impact: chunks > 12 ? 'high' : 'medium',
        why: `The server keeps about ${Math.pow(2 * chunks + 1, 2).toLocaleString('en-US')} chunks loaded around every player. At 10 it is 441. Loaded chunks cost memory and CPU time.`,
        notice: 'Players see less far: the world ends in fog a few chunks earlier.',
        depends: 'With many players or little memory, 6 to 8 is common.',
    })),
    notAbove('simulation-distance', 'Simulation distance', [
        { file: 'spigot', path: [...WORLD, 'simulation-distance'], inherits: isDefaultWord },
        { file: 'properties', path: ['simulation-distance'] },
    ], 10, () => ({
        impact: 'high',
        why: 'Mobs, crops, farms and redstone keep running in every chunk within this distance of a player. No other setting has a larger effect on tick time.',
        notice: 'Farms and machines more than 10 chunks from every player pause until someone comes closer.',
        depends: 'Busy servers often go down to 6 or 8.',
    })),
    notAbove('spawn-limit-monsters', 'Monster limit', [
        { file: 'paper', path: ['entities', 'spawning', 'spawn-limits', 'monster'], inherits: isNegative },
        { file: 'bukkit', path: ['spawn-limits', 'monsters'] },
    ], 70, (limit) => ({
        impact: limit > 140 ? 'high' : 'medium',
        why: `More monsters are allowed than in the normal game (${limit} instead of 70). Every one of them costs tick time.`,
        notice: 'As many monsters as in single player. Mob farms built for the higher limit give less.',
    })),
    notAbove('spawn-limit-animals', 'Animal limit', [
        { file: 'paper', path: ['entities', 'spawning', 'spawn-limits', 'creature'], inherits: isNegative },
        { file: 'bukkit', path: ['spawn-limits', 'animals'] },
    ], 10, (limit) => ({
        impact: 'medium',
        why: `More wild animals are allowed than in the normal game (${limit} instead of 10). Every one of them costs tick time.`,
        notice: 'Fewer wild animals spawn in new areas. Animals that players breed are not affected.',
    })),
    notAbove('mob-spawn-range', 'Mob spawn range', [{ file: 'spigot', path: [...WORLD, 'mob-spawn-range'] }], 8, (chunks) => ({
        impact: 'medium',
        why: `The server tries to spawn mobs up to ${chunks} chunks from every player, farther than the normal game does. That is more work every tick.`,
        notice: 'Nothing in normal play. 8 chunks is what the game itself uses.',
    })),
    activationRange('monsters', 'monsters', 'monsters', 32),
    activationRange('animals', 'animals', 'animals', 32),
    activationRange('villagers', 'villagers', 'villagers', 32),
    activationRange('misc', 'items and other things', 'dropped items, arrows and the like', 16),
    notAbove('max-entity-collisions', 'Entity collisions', [
        { file: 'paper', path: ['collisions', 'max-entity-collisions'] },
        { file: 'paperLegacy', path: [...WORLD, 'max-entity-collisions'] },
        { file: 'spigot', path: [...WORLD, 'max-entity-collisions'] },
    ], 8, (count) => ({
        impact: 'medium',
        why: `Every mob checks up to ${count} others it touches, every tick. In crowded pens and mob farms that adds up fast.`,
        notice: 'Nothing in normal play. Mobs packed tightly together push each other a little less.',
    })),
    {
        id: 'hopper-transfer',
        label: 'Hopper speed',
        sources: [{ file: 'spigot', path: [...WORLD, 'ticks-per', 'hopper-transfer'] }],
        judge: (value) => {
            const ticks = int(value);
            if (ticks === null || ticks >= 8)
                return null;
            return {
                impact: 'medium',
                set: '8',
                why: `Hoppers move an item every ${ticks} ticks. The normal game uses 8, so every hopper here does more work than it has to.`,
                notice: 'Hoppers move items at the normal speed. Item sorters built for the faster speed may need a check.',
            };
        },
    },
    {
        id: 'autosave',
        label: 'World save interval',
        sources: [
            {
                file: 'paper',
                path: ['chunks', 'auto-save-interval'],
                inherits: (value) => isDefaultWord(value) || isNegative(value),
            },
            { file: 'bukkit', path: ['ticks-per', 'autosave'] },
        ],
        judge: (value) => {
            const ticks = int(value);
            // 0 and below switch saving off; the normal interval is 6000 ticks. Only a clearly shorter one counts.
            if (ticks === null || ticks <= 0 || ticks >= 3000)
                return null;
            return {
                impact: 'medium',
                set: '6000',
                why: `The world is saved every ${ticksAsTime(ticks)}. Saving this often can make the game stutter, most of all on large worlds.`,
                notice: `Nothing while playing. After a crash up to 5 minutes of progress can be lost, instead of ${ticksAsTime(ticks)}.`,
            };
        },
    },
    notAbove('max-auto-save-chunks', 'Chunks saved per tick', [
        { file: 'paper', path: ['chunks', 'max-auto-save-chunks-per-tick'] },
        { file: 'paperLegacy', path: [...WORLD, 'max-auto-save-chunks-per-tick'] },
    ], 24, (count) => ({
        impact: 'medium',
        why: `Up to ${count} chunks are written to disk in a single tick. On a slow disk the game stutters while the world saves.`,
        notice: 'Nothing. Saving is spread over more ticks.',
    })),
    notAbove('despawn-hard', 'Monster despawn range', [
        { file: 'paper', path: ['entities', 'spawning', 'despawn-ranges', 'monster', 'hard'] },
        { file: 'paperLegacy', path: [...WORLD, 'despawn-ranges', 'hard'] },
    ], 128, (blocks) => ({
        impact: 'medium',
        why: `Monsters only vanish once they are more than ${blocks} blocks from every player. Until then they count against the limit and cost tick time.`,
        notice: 'Monsters far away from everyone vanish sooner, as in the normal game.',
    })),
    shouldBeOn('dab', 'Distant mob thinking', [{ file: 'pufferfish', path: ['dab', 'enabled'] }], {
        impact: 'medium',
        why: 'Mobs far away from players think as often as mobs right next to them. With this on, distant mobs think less often.',
        notice: 'Mobs far from players react a little slower. Very large mob farms can give slightly less.',
    }),
    shouldBeOn('async-mob-spawning', 'Mob spawning beside the game loop', [{ file: 'pufferfish', path: ['enable-async-mob-spawning'] }], {
        impact: 'medium',
        why: 'Part of the work of spawning mobs can run beside the main game loop, but it is switched off.',
        notice: 'Nothing.',
        depends: 'It only works while per-player-mob-spawns is on in the Paper world settings, which is the default.',
    }),
    notAbove('item-despawn-rate', 'Dropped item lifetime', [{ file: 'spigot', path: [...WORLD, 'item-despawn-rate'] }], 6000, (ticks) => ({
        impact: ticks >= 24000 ? 'medium' : 'low',
        why: `Dropped items stay for ${ticksAsTime(ticks)} before they vanish. The longer they stay, the more of them the server has to keep track of.`,
        notice: 'Dropped items vanish after 5 minutes, as in the normal game. Players have less time to get their things back after dying.',
    })),
    {
        id: 'merge-radius-item',
        label: 'Item merge radius',
        sources: [{ file: 'spigot', path: [...WORLD, 'merge-radius', 'item'] }],
        judge: (value) => {
            const radius = decimal(value);
            if (radius === null || radius >= 2)
                return null;
            return {
                impact: 'low',
                set: '2.5',
                why: `Dropped items of the same kind only join into one stack when they lie within ${radius} blocks of each other. A wider radius leaves fewer separate items for the server to track.`,
                notice: 'Items lying close together join into one stack a little sooner. Nothing is lost.',
            };
        },
    },
    shouldBeOn('prevent-unloaded-chunks', 'Moving into unloaded chunks', [
        { file: 'paper', path: ['chunks', 'prevent-moving-into-unloaded-chunks'] },
        { file: 'paperLegacy', path: [...WORLD, 'prevent-moving-into-unloaded-chunks'] },
    ], {
        impact: 'low',
        why: 'When a player moves faster than the world loads, the whole server waits for those chunks.',
        notice: 'Fast travellers (elytra, boats on ice) are held back for a moment when they outrun the world, instead of everyone lagging.',
    }),
    shouldBeOn('optimize-explosions', 'Faster explosions', [
        { file: 'paper', path: ['environment', 'optimize-explosions'] },
        { file: 'paperLegacy', path: [...WORLD, 'optimize-explosions'] },
    ], {
        impact: 'low',
        why: 'Large explosions (lots of TNT, many creepers) are worked out the slow way and can freeze the server for a moment.',
        notice: 'Almost nothing. Damage from explosions can differ very slightly.',
    }),
    {
        id: 'redstone',
        label: 'Redstone engine',
        sources: [{ file: 'paper', path: ['misc', 'redstone-implementation'] }],
        judge: (value) => value.toUpperCase() !== 'VANILLA'
            ? null
            : {
                impact: 'low',
                set: 'ALTERNATE_CURRENT',
                why: 'Redstone dust is worked out the original, slow way. The alternative does the same job with far fewer block updates.',
                notice: 'Almost nothing. A few machines that rely on the exact order of redstone updates may behave differently.',
                depends: 'Worth it when players build redstone machines or farms.',
            },
    },
    shouldBeOn('hopper-cooldown', 'Rest for full hoppers', [
        { file: 'paper', path: ['hopper', 'cooldown-when-full'] },
        { file: 'paperLegacy', path: [...WORLD, 'hopper', 'cooldown-when-full'] },
    ], {
        impact: 'low',
        why: 'A full hopper keeps trying to pull in more items every tick instead of resting for a moment.',
        notice: 'Nothing.',
    }),
    shouldBeOn('dolphin-treasure', 'Dolphin treasure search', [{ file: 'purpur', path: [...WORLD, 'mobs', 'dolphin', 'disable-treasure-searching'] }], {
        impact: 'low',
        why: 'A dolphin that was fed looks for the nearest treasure, and that search can freeze the server for seconds.',
        notice: 'Dolphins no longer lead players to shipwrecks and ruins.',
    }),
    {
        id: 'compression',
        label: 'Network compression',
        sources: [{ file: 'properties', path: ['network-compression-threshold'] }],
        judge: (value) => {
            const bytes = int(value);
            // -1 switches compression off, which costs no CPU time at all.
            if (bytes === null || bytes < 0 || bytes >= 256)
                return null;
            return {
                impact: 'low',
                set: '256',
                why: bytes === 0
                    ? 'Every packet is compressed, even the tiny ones. That costs CPU time and saves almost no data.'
                    : `Packets from ${bytes} bytes up are compressed. For small packets that costs CPU time and saves almost no data.`,
                notice: 'Nothing. 256 is the normal value.',
            };
        },
    },
];
/** How many settings the table holds. */
export const RULE_COUNT = RULES.length;
const FILE_ORDER = ['properties', 'spigot', 'bukkit', 'paper', 'paperLegacy', 'pufferfish', 'purpur'];
const IMPACT_ORDER = ['high', 'medium', 'low'];
/**
 * The value of a setting as it is written in a file, trimmed; null when the key is not there or (for YAML)
 * cannot be read safely from its line.
 */
export const readSetting = (text, place) => {
    if (place.file === 'properties') {
        const value = toMap(parseProperties(text))[place.path[0]];
        return value === undefined ? null : value.trim();
    }
    const hit = findYamlScalar(text, place.path);
    return hit ? hit.value : null;
};
/**
 * Changes one setting in the text of its file and returns the new text. Only the line of that key changes;
 * comments and order stay. Returns null when the key is not in the file or its line cannot be changed
 * safely: nothing is ever added.
 */
export const writeSetting = (text, place, value) => {
    if (place.file !== 'properties')
        return setYamlScalar(text, place.path, value);
    const lines = parseProperties(text);
    const key = place.path[0];
    if (!/^[\w.+-]+$/.test(value) || !lines.some((line) => line.key === key))
        return null;
    return serializeProperties(lines, { [key]: value });
};
/**
 * Checks the settings table against the files that were read. A setting that is missing from its file, or
 * whose value is not a plain number, switch or word, is skipped: the server then uses its default, or the
 * check cannot be sure. Never throws.
 */
export const auditSettings = (texts) => {
    const findings = [];
    let checked = 0;
    for (const rule of RULES) {
        for (const source of rule.sources) {
            const text = texts[source.file];
            if (text === undefined)
                continue;
            const value = readSetting(text, source);
            if (value === null || (source.inherits && source.inherits(value)))
                continue;
            checked++;
            const advice = rule.judge(value);
            if (advice) {
                findings.push({
                    id: rule.id,
                    label: rule.label,
                    impact: advice.impact,
                    file: source.file,
                    path: source.path,
                    key: source.path.join('.'),
                    current: value,
                    suggested: advice.set,
                    why: advice.why,
                    notice: advice.notice,
                    depends: advice.depends,
                });
            }
            break;
        }
    }
    findings.sort((a, b) => IMPACT_ORDER.indexOf(a.impact) - IMPACT_ORDER.indexOf(b.impact));
    return { findings, checked, files: FILE_ORDER.filter((file) => texts[file] !== undefined) };
};
