// Everything the server stores about one player: the player file, the statistics and the advancements.
import { toPlain } from '../lib/nbt.js';
import { prettyId } from '../lib/format.js';
import { readBelongings } from './items.js';
const dimensionOf = (value) => value === -1 || value === '-1'
    ? 'minecraft:the_nether'
    : value === 1 || value === '1'
        ? 'minecraft:the_end'
        : typeof value === 'string' && value && value !== '0'
            ? value
            : 'minecraft:overworld';
const placeOf = (pos, dimension) => {
    const at = pos && typeof pos === 'object' ? Array.from(pos).map(Number) : [];
    return at.length >= 3 && at.slice(0, 3).every((value) => isFinite(value))
        ? { dimension: dimensionOf(dimension), x: Math.floor(at[0]), y: Math.floor(at[1]), z: Math.floor(at[2]) }
        : null;
};
const numberOr = (value, fallback) => typeof value === 'number' && isFinite(value) ? value : fallback;
const time = (value) => (typeof value === 'number' && value > 0 ? value : null);
/** Reads the root compound of a player file. Missing parts get sensible defaults; nothing throws. */
export const readPlayerFile = (root) => {
    const data = toPlain(root) || {};
    const attributes = [].concat(data.attributes || data.Attributes || []);
    const maximum = attributes.find((entry) => entry && /max_?health$/i.test(String(entry.id || entry.Name)));
    const effects = [].concat(data.active_effects || data.ActiveEffects || []);
    const bukkit = data.bukkit && typeof data.bukkit === 'object' ? data.bukkit : {};
    const respawn = data.respawn && typeof data.respawn === 'object' ? data.respawn : null;
    const death = data.LastDeathLocation && typeof data.LastDeathLocation === 'object' ? data.LastDeathLocation : null;
    return {
        ...readBelongings(data),
        name: typeof bukkit.lastKnownName === 'string' ? bukkit.lastKnownName : null,
        health: numberOr(data.Health, 20),
        maxHealth: Math.max(1, numberOr(maximum && (maximum.base ?? maximum.Base), 20)),
        food: numberOr(data.foodLevel, 20),
        level: numberOr(data.XpLevel, 0),
        progress: Math.max(0, Math.min(1, numberOr(data.XpP, 0))),
        gameMode: numberOr(data.playerGameType, 0),
        place: placeOf(data.Pos, data.Dimension),
        spawn: respawn
            ? placeOf(respawn.pos, respawn.dimension)
            : typeof data.SpawnX === 'number'
                ? placeOf([data.SpawnX, data.SpawnY, data.SpawnZ], data.SpawnDimension)
                : null,
        lastDeath: death ? placeOf(death.pos, death.dimension) : null,
        effects: effects
            .filter((effect) => effect && typeof effect.id === 'string')
            .slice(0, 12)
            .map((effect) => ({
            name: prettyId(effect.id),
            level: numberOr(effect.amplifier, 0) + 1,
            seconds: numberOr(effect.duration, 0) < 0 ? null : Math.round(numberOr(effect.duration, 0) / 20),
        })),
        selectedSlot: numberOr(data.SelectedItemSlot, -1),
        firstPlayed: time(bukkit.firstPlayed),
        lastPlayed: time(bukkit.lastPlayed),
    };
};
const counts = (value) => value && typeof value === 'object'
    ? Object.keys(value)
        .filter((key) => typeof value[key] === 'number')
        .map((key) => [key, value[key]])
    : [];
const top = (list) => list
    .slice()
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
const total = (list) => list.reduce((sum, [, count]) => sum + count, 0);
/** Reads a statistics file (1.13 and newer). Null when it holds no statistics in that layout. */
export const readStats = (json) => {
    const stats = json && typeof json === 'object' ? json.stats : null;
    if (!stats || typeof stats !== 'object')
        return null;
    const custom = {};
    counts(stats['minecraft:custom']).forEach(([key, value]) => (custom[key.replace(/^minecraft:/, '')] = value));
    const mined = counts(stats['minecraft:mined']);
    const killed = counts(stats['minecraft:killed']);
    return {
        playTicks: custom.play_time ?? custom.play_one_minute ?? 0,
        deaths: custom.deaths || 0,
        mobKills: custom.mob_kills || 0,
        playerKills: custom.player_kills || 0,
        jumps: custom.jump || 0,
        distance: Object.keys(custom)
            .filter((key) => key.endsWith('_one_cm'))
            .reduce((sum, key) => sum + custom[key], 0) / 100,
        mined: total(mined),
        crafted: total(counts(stats['minecraft:crafted'])),
        damageDealt: (custom.damage_dealt || 0) / 10,
        sleeps: custom.sleep_in_bed || 0,
        trades: custom.traded_with_villager || 0,
        topMined: top(mined),
        topKilled: top(killed),
    };
};
/** Counts finished advancements; recipe unlocks are left out. */
export const readAdvancements = (json) => {
    if (!json || typeof json !== 'object')
        return null;
    const done = Object.keys(json)
        .filter((key) => json[key] && json[key].done === true && !/^[^:]*:recipes\//.test(key))
        .map((key) => {
        const criteria = json[key].criteria;
        const times = (criteria && typeof criteria === 'object' ? Object.keys(criteria) : [])
            .map((name) => {
            const match = /^(\S+) (\S+) ([+-]\d{2}):?(\d{2})$/.exec(String(criteria[name]));
            return match ? Date.parse(`${match[1]}T${match[2]}${match[3]}:${match[4]}`) : NaN;
        })
            .filter((at) => !isNaN(at));
        return { title: prettyId(key.replace(/^.*\//, '')), at: times.length ? Math.max(...times) : 0 };
    });
    if (!done.length && !Object.keys(json).some((key) => key !== 'DataVersion'))
        return null;
    return { done: done.length, latest: done.sort((a, b) => b.at - a.at).slice(0, 4) };
};
export const classicFolders = (level) => ({
    data: `/${level}/playerdata`,
    stats: `/${level}/stats`,
    advancements: `/${level}/advancements`,
});
export const newFolders = (level) => ({
    data: `/${level}/players/data`,
    stats: `/${level}/players/stats`,
    advancements: `/${level}/players/advancements`,
});
