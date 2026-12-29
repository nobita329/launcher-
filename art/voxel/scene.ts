/**
 * Deterministic generation of the voxel scenes: a floating island for one seed, and a wide repeating
 * landscape. Pure functions: the same input always gives the same model.
 */
import { blockAt, cellNoise, createRandom, isSolid, K, Palette, Random, Rgb, setBlock, VoxelModel } from './blocks';
import * as stamp from './stamps';

/** The kinds of island. */
export const BIOMES = [
    'meadow',
    'forest',
    'desert',
    'snow',
    'mesa',
    'fungal',
    'sea',
    'volcano',
    'blossom',
    'crystal',
    'autumn',
    'ruins',
] as const;

/** One of `BIOMES`. */
export type Biome = typeof BIOMES[number];

/** Options of `makeIsland`. */
export interface IslandOptions {
    /** Forces a biome instead of letting the seed choose. */
    biome?: Biome;
}

const SIDE = 17;
const MID = 8;
const GROUND = 9;
const TALL = 28;

const rgb = (hex: string): Rgb => [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
];

const BASE: Palette = {
    grass: rgb('80bd63'),
    dirt: rgb('a06f4e'),
    stone: rgb('949bad'),
    deep: rgb('747a90'),
    sand: rgb('f0d79c'),
    leaves: rgb('4f9e52'),
    leavesAlt: rgb('67b45a'),
    log: rgb('7d5539'),
    wall: rgb('f3e6cc'),
    roof: rgb('d0573f'),
    trim: rgb('8a5d3e'),
    cap: rgb('d9544f'),
    ore: rgb('f0b94a'),
    crystal: rgb('74dfe0'),
    water: rgb('4fb0de'),
    flower: rgb('f7d154'),
    flag: rgb('e2574c'),
};

const LOOKS: Record<Biome, Partial<Palette>> = {
    meadow: {},
    forest: { grass: rgb('6aae58'), leaves: rgb('2f7d55'), leavesAlt: rgb('3f9160'), wall: rgb('b98458') },
    desert: {
        dirt: rgb('e0b878'),
        stone: rgb('cf9f68'),
        deep: rgb('b08258'),
        leaves: rgb('5fa64e'),
        wall: rgb('f1dcb4'),
    },
    snow: {
        dirt: rgb('8b7a7c'),
        leaves: rgb('3b7f73'),
        leavesAlt: rgb('4b9182'),
        wall: rgb('b07d57'),
        deep: rgb('6d7a9c'),
    },
    mesa: {
        grass: rgb('d98a4e'),
        dirt: rgb('c2623f'),
        stone: rgb('b5573d'),
        deep: rgb('8e4238'),
        leaves: rgb('8fa04a'),
    },
    fungal: {
        grass: rgb('9a86c4'),
        dirt: rgb('7d6288'),
        stone: rgb('8c86a8'),
        deep: rgb('676184'),
        flower: rgb('8ff0d0'),
    },
    sea: { leaves: rgb('5cae57'), dirt: rgb('dcbf86'), wall: rgb('f8f4ea'), roof: rgb('d0573f') },
    volcano: {
        stone: rgb('6b6675'),
        deep: rgb('514c5c'),
        dirt: rgb('5d5563'),
        grass: rgb('77736f'),
        ore: rgb('ff8f3a'),
    },
    blossom: {
        grass: rgb('96cc74'),
        leaves: rgb('f4a3bf'),
        leavesAlt: rgb('fbc3d3'),
        wall: rgb('f6ecdc'),
        log: rgb('6b4a48'),
    },
    crystal: { stone: rgb('8f96b4'), deep: rgb('686d90'), grass: rgb('6fb9a0'), ore: rgb('b98cf5') },
    autumn: { grass: rgb('c0b455'), leaves: rgb('e2823a'), leavesAlt: rgb('f0a944'), wall: rgb('efdcbc') },
    ruins: { grass: rgb('78b868'), leaves: rgb('3f9560'), leavesAlt: rgb('5aab62'), ore: rgb('74dfe0') },
};

const ROOFS = ['d0573f', '4a7fb8', '2f9ba6', '9463a8', 'dd9a3c', '66708a', 'c04f70'].map(rgb);
const FLAGS = ['e2574c', '3f8fd2', 'f2b63c', '53b36a', 'b070d0', 'f08a3c', 'f4f4f4'].map(rgb);
const FLOWERS = ['f7d154', 'f58fb0', 'ffffff', 'b596f0', 'f27a5a'].map(rgb);
const CAPS = ['d9544f', 'c2589c', '4fa3b5', 'e08a45'].map(rgb);
const CRYSTALS = ['74dfe0', 'c08cf7', 'f58fc8', '8df0a4'].map(rgb);

/** One island while it is being built. */
interface Plot {
    m: VoxelModel;
    r: Random;
    /** Height above `GROUND` per column, -1 where there is no land. */
    h: Int8Array;
    /** Columns already used by something. */
    used: Uint8Array;
}

const at = (x: number, y: number) => y * SIDE + x;
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < SIDE && y < SIDE;
const land = (p: Plot, x: number, y: number) => inside(x, y) && p.h[at(x, y)] >= 0;
const top = (p: Plot, x: number, y: number) => GROUND + p.h[at(x, y)] + 1;

const outline = (r: Random, radius: number, bias = 1): Plot['h'] => {
    const h = new Int8Array(SIDE * SIDE).fill(-1);
    const phase = [r.next() * 6.28, r.next() * 6.28, r.next() * 6.28];
    const square = 2 + r.next() * 1.6;
    for (let y = 0; y < SIDE; y++) {
        for (let x = 0; x < SIDE; x++) {
            const dx = (x - MID) * bias;
            const dy = (y - MID) / bias;
            const a = Math.atan2(dy, dx);
            const wobble = 0.09 * Math.sin(2 * a + phase[0]) + 0.08 * Math.sin(3 * a + phase[1]);
            const reach = radius * (1 + wobble + 0.05 * Math.sin(5 * a + phase[2]));
            const d = Math.pow(Math.pow(Math.abs(dx), square) + Math.pow(Math.abs(dy), square), 1 / square);
            if (d <= reach) h[at(x, y)] = 0;
        }
    }

    return h;
};

/** Raises the land towards the back so that nothing in front hides it. */
const raise = (p: Plot, amount: number, lean: number) => {
    const wave = p.r.next() * 6.28;
    for (let y = 0; y < SIDE; y++) {
        for (let x = 0; x < SIDE; x++) {
            if (!land(p, x, y)) continue;
            const back = (MID - x) * (1 - lean) + (MID - y) * lean;
            const h = (back + 1.2 * Math.sin(x * 0.7 + wave) * Math.cos(y * 0.6 + wave)) / 5;
            p.h[at(x, y)] = Math.max(0, Math.min(amount, Math.round(h * amount)));
        }
    }
};

/** Makes a rectangle level and reserves it, plus the view in front of it. Returns the free height. */
const level = (p: Plot, x: number, y: number, w: number, d: number, view = 2): number => {
    let sum = 0;
    let count = 0;
    for (let dx = 0; dx < w; dx++) {
        for (let dy = 0; dy < d; dy++) {
            if (land(p, x + dx, y + dy)) {
                sum += p.h[at(x + dx, y + dy)];
                count++;
            }
        }
    }
    const h = count ? Math.round(sum / count) : 0;
    for (let dx = 0; dx < w + view; dx++) {
        for (let dy = 0; dy < d + view; dy++) {
            if (!inside(x + dx, y + dy)) continue;
            const i = at(x + dx, y + dy);
            const under = dx < w && dy < d;
            if (under || p.h[i] > h) p.h[i] = p.h[i] < 0 && !under ? -1 : h;
            p.used[i] = Math.max(p.used[i], under ? 2 : 1);
        }
    }

    return GROUND + h + 1;
};

type Skin = (p: Plot, x: number, y: number, depth: number, h: number) => number;

const grassSkin: Skin = (_, __, ___, depth) => (depth === 0 ? K.grass : depth < 3 ? K.dirt : K.stone);

/** Fills the ground and the tapering underside of the island. */
const fill = (p: Plot, skin: Skin, depthMax: number) => {
    const { m, r } = p;
    const salt = r.int(0, 999);
    for (let y = 0; y < SIDE; y++) {
        for (let x = 0; x < SIDE; x++) {
            if (!land(p, x, y)) continue;
            // Distance to the nearest gap decides how far the rock hangs down.
            let edge = 9;
            for (let dy = -7; dy <= 7; dy++) {
                for (let dx = -7; dx <= 7; dx++) {
                    if (!land(p, x + dx, y + dy)) edge = Math.min(edge, Math.hypot(dx, dy));
                }
            }
            const rough = cellNoise(x, y, 0, salt);
            const down =
                0.6 + Math.pow(edge / 6, 1.15) * (depthMax + 2.6) + rough * 1.1 + (rough > 0.9 && edge > 2 ? 1.4 : 0);
            const h = p.h[at(x, y)];
            const low = Math.max(0, GROUND - Math.round(down));
            for (let z = low; z <= GROUND + h; z++) {
                const depth = GROUND + h - z;
                let kind = skin(p, x, y, depth, z);
                if (kind === K.stone && z < GROUND - 1) {
                    const n = cellNoise(x, y, z, salt);
                    kind = n > 0.93 ? K.ore : n + (GROUND - z) * 0.09 > 0.85 ? K.deep : K.stone;
                }
                setBlock(m, x, y, z, kind);
            }
        }
    }
};

/** Digs a pool and, when it reaches the rim, lets it pour over the edge. */
const pool = (p: Plot, cx: number, cy: number, radius: number, liquid: number, spill: boolean) => {
    const { m, r } = p;
    const molten = liquid === K.lava;
    const carve = (x: number, y: number) => {
        if (!land(p, x, y) || p.used[at(x, y)] === 2) return false;
        const z = GROUND + p.h[at(x, y)];
        if (p.h[at(x, y)] > 0 && !molten) return false;
        setBlock(m, x, y, z, liquid);
        if (!isSolid(blockAt(m, x, y, z - 1))) setBlock(m, x, y, z - 1, molten ? K.basalt : K.dirt);
        p.used[at(x, y)] = 2;

        return true;
    };
    for (let y = 0; y < SIDE; y++) {
        for (let x = 0; x < SIDE; x++) {
            if (Math.hypot(x - cx, y - cy) <= radius + (cellNoise(x, y, 7) - 0.5) * 0.5) carve(x, y);
        }
    }
    if (!spill) return;
    const alongX = r.chance(0.5);
    let x = Math.round(cx);
    let y = Math.round(cy);
    while (land(p, x, y)) {
        carve(x, y);
        if (alongX) x++;
        else y++;
    }
    if (!inside(x, y)) return;
    const length = r.int(5, 7);
    for (let i = 0; i < length; i++) setBlock(m, x, y, GROUND - i, molten ? K.lavaFall : K.fall);
};

/** Free columns, shuffled; `front` keeps only those in the front half, `back` those behind the middle. */
const spots = (p: Plot, where: 'any' | 'front' | 'back' = 'any'): [number, number][] => {
    const list: [number, number][] = [];
    for (let y = 1; y < SIDE - 1; y++) {
        for (let x = 1; x < SIDE - 1; x++) {
            if (!land(p, x, y) || p.used[at(x, y)]) continue;
            if (where === 'front' && x + y < MID * 2) continue;
            if (where === 'back' && x + y > MID * 2 + 1) continue;
            list.push([x, y]);
        }
    }
    for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(p.r.next() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
    }

    return list;
};

/** Plants up to `count` tall things, at least `gap` apart, never in front of a landmark. */
const plant = (p: Plot, count: number, gap: number, grow: (x: number, y: number, z: number) => void) => {
    const placed: [number, number][] = [];
    for (const [x, y] of spots(p)) {
        if (placed.length >= count) break;
        if (placed.some(([a, b]) => Math.max(Math.abs(a - x), Math.abs(b - y)) < gap)) continue;
        // Tall things next to a landmark would hide it or merge with it.
        let crowded = false;
        for (let d = -1; d <= 1; d++) {
            for (let e = -1; e <= 1; e++) crowded = crowded || (inside(x + d, y + e) && p.used[at(x + d, y + e)] === 2);
        }
        if (crowded && gap > 1) continue;
        grow(x, y, top(p, x, y));
        p.used[at(x, y)] = 2;
        placed.push([x, y]);
    }
};

/** Like `spots`, but small things may also stand in the view of a landmark. */
const spotsWithView = (p: Plot, where: 'any' | 'front' | 'back'): [number, number][] => {
    const view: number[] = [];
    p.used.forEach((u, i) => {
        if (u !== 1) return;
        view.push(i);
        p.used[i] = 0;
    });
    const list = spots(p, where).filter(([x, y]) => blockAt(p.m, x, y, top(p, x, y)) === K.air);
    view.forEach((i) => (p.used[i] = 1));

    return list;
};

/** Scatters small things over free ground. */
const scatter = (p: Plot, count: number, kinds: number[], where: 'any' | 'front' | 'back' = 'any') => {
    spotsWithView(p, where)
        .slice(0, count)
        .forEach(([x, y]) => {
            setBlock(p.m, x, y, top(p, x, y), p.r.pick(kinds));
            p.used[at(x, y)] = 2;
        });
};

const lanternPost = (p: Plot, where: 'any' | 'front' = 'front') => {
    const [spot] = spotsWithView(p, where);
    if (!spot) return;
    const z = top(p, spot[0], spot[1]);
    setBlock(p.m, spot[0], spot[1], z, K.fence);
    setBlock(p.m, spot[0], spot[1], z + 1, K.lantern);
    p.used[at(spot[0], spot[1])] = 2;
};

/** Lays a short path from a door towards the front rim. */
const trail = (p: Plot, x: number, y: number) => {
    let cx = x;
    let cy = y;
    for (let i = 0; i < 9 && land(p, cx, cy); i++) {
        const z = GROUND + p.h[at(cx, cy)];
        if (isSolid(blockAt(p.m, cx, cy, z)) && p.used[at(cx, cy)] !== 2) setBlock(p.m, cx, cy, z, K.path);
        p.used[at(cx, cy)] = 2;
        if (p.r.chance(0.3)) cx += 1;
        else cy += 1;
    }
};

const field = (p: Plot, x: number, y: number, w: number, d: number) => {
    for (let dx = 0; dx < w; dx++) {
        for (let dy = 0; dy < d; dy++) {
            const a = x + dx;
            const b = y + dy;
            if (!land(p, a, b) || p.used[at(a, b)] === 2) continue;
            setBlock(p.m, a, b, GROUND + p.h[at(a, b)], K.soil);
            setBlock(p.m, a, b, top(p, a, b), K.crop);
            p.used[at(a, b)] = 2;
        }
    }
};

/** Builds a home near the back and a path from its door. */
const homestead = (p: Plot, storeys = 2) => {
    const turn = p.r.chance(0.5);
    const long = p.r.int(4, 5);
    const x = turn ? 5 : p.r.int(4, 5);
    const y = turn ? p.r.int(4, 5) : 5;
    const w = turn ? 3 : long;
    const d = turn ? long : 3;
    const z = level(p, x, y, w, d);

    return {
        build: () => {
            stamp.house(p.m, x, y, z, turn, long, storeys);
            if (turn) trail(p, x + 3, y + 1);
            else trail(p, x + 1, y + 3);
        },
    };
};

const recipes: Record<Biome, (p: Plot) => void> = {
    meadow: (p) => {
        const { r, m } = p;
        raise(p, r.int(0, 2), r.next());
        const mill = r.chance(0.4);
        const site = mill ? level(p, 5, 5, 3, 4) : 0;
        const home = mill ? undefined : homestead(p);
        fill(p, grassSkin, 5.5);
        if (mill) stamp.windmill(m, 5, 5, site);
        home?.build();
        if (r.chance(0.65)) pool(p, r.pick([5, 11]), 11, r.pick([1.2, 1.8]), K.water, true);
        else field(p, 9, 10, 4, 3);
        plant(p, r.int(2, 3), 4, (x, y, z) => stamp.roundTree(m, r, x, y, z));
        lanternPost(p);
        scatter(p, r.int(1, 2), [K.sheep], 'front');
        scatter(p, r.int(5, 9), [K.flower, K.flower, K.tuft]);
    },
    forest: (p) => {
        const { r, m } = p;
        raise(p, r.int(1, 3), r.next());
        const home = r.chance(0.55) ? homestead(p) : undefined;
        fill(p, grassSkin, 5.5);
        home?.build();
        if (!home) pool(p, 10, 10, 1.7, K.water, r.chance(0.7));
        plant(p, home ? 5 : 8, 3, (x, y, z) => stamp.pine(m, r, x, y, z, r.chance(0.5)));
        lanternPost(p);
        scatter(p, 7, [K.toadstool, K.tuft, K.tuft, K.bush]);
    },
    desert: (p) => {
        const { r, m } = p;
        raise(p, r.int(0, 1), r.next());
        const tomb = r.chance(0.6);
        const site = tomb ? level(p, 4, 4, 7, 7, 1) : 0;
        const home = tomb ? undefined : homestead(p);
        fill(p, (_, __, ___, depth) => (depth < 2 ? K.sand : depth < 4 ? K.sandstone : K.stone), 5);
        if (tomb) stamp.pyramid(m, 4, 4, site, 7);
        home?.build();
        if (r.chance(0.7)) pool(p, tomb ? 12 : 11, tomb ? 8 : 11, 1.3, K.water, r.chance(0.5));
        plant(p, tomb ? 1 : 2, 4, (x, y, z) => stamp.palm(m, r, x, y, z));
        spots(p)
            .slice(0, r.int(2, 4))
            .forEach(([x, y]) => {
                const tall = r.int(1, 2);
                for (let i = 0; i < tall; i++) setBlock(m, x, y, top(p, x, y) + i, K.cactus);
                p.used[at(x, y)] = 2;
            });
        scatter(p, 3, [K.tuft]);
        lanternPost(p);
    },
    snow: (p) => {
        const { r, m } = p;
        raise(p, r.int(1, 3), r.next());
        const dome = r.chance(0.45);
        const site = dome ? level(p, 5, 5, 5, 6) : 0;
        const home = dome ? undefined : homestead(p);
        fill(p, (_, __, ___, depth) => (depth === 0 ? K.snow : depth < 2 ? K.dirt : K.stone), 6);
        if (dome) stamp.igloo(m, 5, 5, site);
        if (home) {
            home.build();
            // A white roof: snow settles on every open roof block.
            for (let y = 0; y < SIDE; y++) {
                for (let x = 0; x < SIDE; x++) {
                    for (let z = GROUND; z < TALL - 1; z++) {
                        if (blockAt(m, x, y, z) === K.roof && blockAt(m, x, y, z + 1) === K.air) {
                            setBlock(m, x, y, z + 1, K.snowLayer);
                        }
                    }
                }
            }
        }
        if (r.chance(0.6)) pool(p, 11, 10, 1.7, K.ice, false);
        plant(p, dome ? 3 : 4, dome ? 4 : 3, (x, y, z) => stamp.pine(m, r, x, y, z, r.chance(0.4), true));
        lanternPost(p);
    },
    mesa: (p) => {
        const { r, m } = p;
        const towers = r.int(2, 3);
        const peaks = [
            [5, 5, r.int(6, 8), 2.6],
            [9, 4, r.int(3, 5), 1.9],
            [4, 10, r.int(2, 5), 1.7],
        ].slice(0, towers);
        for (let y = 0; y < SIDE; y++) {
            for (let x = 0; x < SIDE; x++) {
                if (!land(p, x, y)) continue;
                for (const [px, py, h, reach] of peaks) {
                    const d = Math.hypot(x - px, y - py) + (cellNoise(x, y, 3) - 0.5) * 0.6;
                    if (d < reach) p.h[at(x, y)] = Math.max(p.h[at(x, y)], h);
                    else if (d < reach + 1) p.h[at(x, y)] = Math.max(p.h[at(x, y)], h >> 1);
                }
                if (p.h[at(x, y)] > 0) p.used[at(x, y)] = 2;
            }
        }
        const bands = [K.clayA, K.clayB, K.clayA, K.clayC, K.clayD, K.clayA, K.clayB, K.clayC];
        const shift = r.int(0, 7);
        fill(
            p,
            (_, __, ___, depth, z) =>
                z > GROUND - 4 ? (depth === 0 && z === GROUND ? K.sand : bands[(z + shift) % 8]) : K.stone,
            5.5
        );
        if (r.chance(0.6)) pool(p, 11, 11, 1.4, K.water, true);
        else if (p.h[at(10, 10)] === 0) {
            level(p, 9, 8, 5, 5, 0);
            stamp.camp(m, 9, 8, GROUND + 1);
        }
        plant(p, 1, 3, (x, y, z) => stamp.flatTree(m, r, x, y, z));
        scatter(p, 3, [K.cactus]);
        scatter(p, 4, [K.tuft]);
        lanternPost(p);
    },
    fungal: (p) => {
        const { r, m } = p;
        raise(p, r.int(0, 2), r.next());
        const site = level(p, 5, 5, 3, 3);
        fill(p, grassSkin, 5.5);
        stamp.toadstool(m, r, 6, 6, site, true);
        trail(p, 6, 8);
        if (r.chance(0.5)) pool(p, 11, 10, 1.4, K.water, true);
        plant(p, r.int(2, 3), 4, (x, y, z) => stamp.toadstool(m, r, x, y, z));
        scatter(p, 9, [K.glowcap, K.toadstool, K.tuft]);
    },
    sea: (p) => {
        const { r, m } = p;
        const light = r.chance(0.65);
        fill(
            p,
            (_, x, y, depth) =>
                depth === 0 && Math.hypot(x - 6, y - 6) > 3.6 ? K.water : depth < 2 ? K.sand : K.stone,
            5
        );
        for (let y = 0; y < SIDE; y++) {
            for (let x = 0; x < SIDE; x++)
                if (land(p, x, y) && blockAt(m, x, y, GROUND) === K.water) p.used[at(x, y)] = 2;
        }
        if (light) {
            for (let dx = -1; dx < 4; dx++) {
                for (let dy = -1; dy < 4; dy++) if (r.chance(0.8)) setBlock(m, 5 + dx, 5 + dy, GROUND + 1, K.stone);
            }
            stamp.lighthouse(m, 5, 5, GROUND + 2, r.int(5, 7));
            for (let y = 3; y < 10; y++) for (let x = 3; x < 10; x++) p.used[at(x, y)] = 2;
        } else {
            level(p, 5, 5, 4, 3);
            stamp.house(m, 5, 5, GROUND + 1, false, 4, 2);
            plant(p, 2, 3, (x, y, z) => stamp.palm(m, r, x, y, z));
        }
        // A pier, a boat and a couple of rocks in the shallows.
        for (let i = 9; i < 13; i++) if (blockAt(m, i, 7, GROUND) === K.water) setBlock(m, i, 7, GROUND, K.planks);
        [
            [11, 10],
            [8, 12],
            [12, 6],
        ].forEach(([x, y], i) => {
            if (blockAt(m, x, y, GROUND) !== K.water) return;
            if (i === 0) {
                setBlock(m, x, y, GROUND + 1, K.boat);
                setBlock(m, x, y, GROUND + 2, K.sail);
            } else if (r.chance(0.7)) {
                setBlock(m, x, y, GROUND, K.stone);
                if (r.chance(0.5)) setBlock(m, x, y, GROUND + 1, K.stone);
            }
        });
        scatter(p, 3, [K.tuft]);
        // Water runs over the rim on one side.
        for (let x = MID - 1; x <= MID + 1; x++) {
            let y = SIDE - 1;
            while (y > 0 && !land(p, x, y)) y--;
            if (y + 1 < SIDE && blockAt(m, x, y, GROUND) === K.water) {
                const length = r.int(4, 7);
                for (let i = 0; i < length; i++) setBlock(m, x, y + 1, GROUND - i, K.fall);
            }
        }
    },
    volcano: (p) => {
        const { r, m } = p;
        const cx = 6;
        const cy = 6;
        const peak = r.int(4, 8);
        const slope = 1 + r.next() * 0.8;
        for (let y = 0; y < SIDE; y++) {
            for (let x = 0; x < SIDE; x++) {
                if (!land(p, x, y)) continue;
                const d = Math.hypot(x - cx, y - cy) + (cellNoise(x, y, 5) - 0.5) * 0.35;
                // The rim stands one block above the lava at the back and is open towards the viewer.
                const rim = d < 2.6 && x + y < cx + cy + 2 ? 1 : 0;
                const h = d < 1.7 ? peak - 1 : Math.round(peak - 1 + rim - Math.max(0, d - 2.2) * slope);
                p.h[at(x, y)] = Math.max(0, h);
                if (h > 0) p.used[at(x, y)] = 2;
            }
        }
        fill(
            p,
            (_, x, y, depth, z) =>
                z > GROUND - 2 && cellNoise(x, y, z, 9) < 0.3 ? K.deep : depth < 3 ? K.basalt : K.stone,
            5.5
        );
        for (let y = cy - 1; y <= cy + 1; y++) {
            for (let x = cx - 1; x <= cx + 1; x++) {
                if (Math.hypot(x - cx, y - cy) < 1.7 && p.h[at(x, y)] === peak - 1) {
                    setBlock(m, x, y, GROUND + peak - 1, K.lava);
                }
            }
        }
        // One stream runs down the slope and off the island.
        const alongX = r.chance(0.5);
        let x = cx;
        let y = cy;
        let last = GROUND + peak - 1;
        while (land(p, x, y)) {
            const z = GROUND + p.h[at(x, y)];
            for (let i = z; i < last; i++) setBlock(m, x, y, i, K.lava);
            setBlock(m, x, y, z, K.lava);
            last = z;
            if (alongX) x++;
            else y++;
            if (r.chance(0.25)) {
                if (alongX) y++;
                else x++;
            }
        }
        if (inside(x, y)) for (let i = 0; i < 5; i++) setBlock(m, x, y, GROUND - i, K.lavaFall);
        m.smoke.push([cx, cy, GROUND + peak + 1]);
        plant(p, 2, 3, (a, b, z) => {
            setBlock(m, a, b, z, K.log);
            setBlock(m, a, b, z + 1, K.log);
            setBlock(m, a, b, z + 2, K.fence);
        });
        scatter(p, 5, [K.ember, K.crystalSmall, K.tuft]);
        lanternPost(p);
    },
    blossom: (p) => {
        const { r, m } = p;
        raise(p, r.int(0, 2), r.next());
        const shrine = r.chance(0.65);
        const site = shrine ? level(p, 4, 4, 5, 5) : 0;
        fill(p, grassSkin, 5.5);
        if (shrine) {
            stamp.pavilion(m, 4, 4, site);
            trail(p, 6, 9);
        } else {
            stamp.roundTree(m, r, 6, 6, top(p, 6, 6), true);
            for (let y = 4; y < 9; y++) for (let x = 4; x < 9; x++) p.used[at(x, y)] = 2;
        }
        pool(p, 11, 11, 1.7, K.water, true);
        plant(p, r.int(2, 3), 4, (x, y, z) => stamp.roundTree(m, r, x, y, z));
        lanternPost(p);
        scatter(p, 8, [K.flower, K.tuft]);
    },
    crystal: (p) => {
        const { r, m } = p;
        raise(p, r.int(1, 3), r.next());
        const site = level(p, 5, 5, 3, 3, 1);
        fill(p, (_, x, y, depth) => (depth === 0 && cellNoise(x, y, 1) > 0.45 ? K.grass : K.stone), 6.5);
        stamp.crystals(m, r, 6, 6, site, r.int(5, 7));
        plant(p, r.int(3, 5), 3, (x, y, z) => stamp.crystals(m, r, x, y, z, r.int(1, 3)));
        if (r.chance(0.6)) pool(p, 11, 11, 1.4, K.water, true);
        scatter(p, 6, [K.crystalSmall, K.tuft]);
    },
    autumn: (p) => {
        const { r, m } = p;
        raise(p, r.int(1, 2), r.next());
        const tower = r.chance(0.5);
        const site = tower ? level(p, 5, 5, 3, 3) : 0;
        const home = tower ? undefined : homestead(p);
        fill(p, grassSkin, 5.5);
        if (tower) {
            stamp.keep(m, 5, 5, site, r.int(5, 7));
            trail(p, 6, 8);
        }
        home?.build();
        if (r.chance(0.5)) pool(p, 11, 10, 1.6, K.water, true);
        else field(p, 10, 9, 3, 4);
        plant(p, r.int(3, 4), 3, (x, y, z) => stamp.roundTree(m, r, x, y, z));
        lanternPost(p);
        scatter(p, 6, [K.tuft, K.bush, K.flower]);
    },
    ruins: (p) => {
        const { r, m } = p;
        raise(p, r.int(1, 2), r.next());
        const castle = r.chance(0.45);
        const site = castle ? level(p, 4, 5, 3, 3) : level(p, 4, 6, 5, 2);
        fill(p, grassSkin, 6);
        if (castle) {
            stamp.keep(m, 4, 5, site, r.int(6, 7));
            for (let i = 7; i < 12; i++) {
                if (!land(p, i, 6)) continue;
                const z = top(p, i, 6);
                for (let h = 0; h < 3 - (i > 9 ? 1 : 0); h++)
                    setBlock(m, i, 6, z + h, r.chance(0.3) ? K.moss : K.brick);
                p.used[at(i, 6)] = 2;
            }
        } else stamp.gate(m, r, 4, 6, site, r.int(4, 5));
        trail(p, 6, 8);
        pool(p, 11, 11, 1.5, K.water, true);
        plant(p, 3, 4, (x, y, z) => stamp.roundTree(m, r, x, y, z, r.chance(0.3)));
        lanternPost(p);
        scatter(p, 8, [K.tuft, K.flower, K.bush]);
    },
};

const makePalette = (r: Random, look: Partial<Palette>): Palette => ({
    ...BASE,
    ...look,
    roof: look.roof ?? r.pick(ROOFS),
    flag: r.pick(FLAGS),
    flower: look.flower ?? r.pick(FLOWERS),
    cap: r.pick(CAPS),
    crystal: r.pick(CRYSTALS),
});

/**
 * Builds the floating island that belongs to a seed. The seed decides the biome, outline, relief, landmark,
 * plants and colours. The model is always 17 by 17 columns and 28 high.
 */
export const makeIsland = (seed: string, options: IslandOptions = {}): VoxelModel => {
    const r = createRandom(`island:${seed}`);
    const chosen = r.pick(BIOMES);
    const biome = options.biome ?? chosen;
    const m: VoxelModel = {
        shape: 'island',
        across: SIDE,
        deep: SIDE * 2 - 1,
        tall: TALL,
        cells: new Uint8Array(SIDE * SIDE * TALL),
        ground: GROUND,
        palette: makePalette(r, LOOKS[biome]),
        biome,
        smoke: [],
    };
    const p: Plot = { m, r, h: outline(r, 5.6 + r.next() * 0.7), used: new Uint8Array(SIDE * SIDE) };
    recipes[biome](p);

    return m;
};

/** Rows of a landscape from the back to the front. */
export const LANDSCAPE_ROWS = 150;
const LANDSCAPE_TALL = 42;
const WATER_LEVEL = 4;

/** Smooth noise from 0 to 1 that repeats after `period` steps along `u`. */
const waves = (salt: number, period: number, cell: number) => {
    const count = Math.max(1, Math.round(period / cell));
    const width = period / count;

    return (u: number, v: number): number => {
        const a = u / width;
        const b = v / cell;
        const i = Math.floor(a);
        const j = Math.floor(b);
        const s = a - i;
        const t = b - j;
        const sx = s * s * (3 - 2 * s);
        const sy = t * t * (3 - 2 * t);
        const n = (di: number, dj: number) => cellNoise((((i + di) % count) + count) % count, j + dj, 0, salt);
        const back = n(0, 0) + (n(1, 0) - n(0, 0)) * sx;
        const front = n(0, 1) + (n(1, 1) - n(0, 1)) * sx;

        return back + (front - back) * sy;
    };
};

/** The same as `makeLandscape`, as a generator that yields often so the work can be spread over frames. */
export function* growLandscape(seed: string, width = 96): Generator<void, VoxelModel, void> {
    const across = Math.max(64, Math.min(160, Math.round(width)));
    const deep = LANDSCAPE_ROWS;
    const r = createRandom(`landscape:${seed}`);
    const [roof, other] = r.chance(0.5) ? [ROOFS[0], ROOFS[1]] : [ROOFS[4], ROOFS[2]];
    const m: VoxelModel = {
        shape: 'strip',
        across,
        deep,
        tall: LANDSCAPE_TALL,
        cells: new Uint8Array(across * deep * LANDSCAPE_TALL),
        ground: 0,
        palette: {
            ...makePalette(r, { grass: rgb('7dba62'), leaves: rgb('3f8f58'), leavesAlt: rgb('57a55c') }),
            roof,
            cap: other,
            flower: r.pick([FLOWERS[0], FLOWERS[3], FLOWERS[4]]),
        },
        biome: 'valley',
        smoke: [],
    };
    const round = across * 2;
    const salt = r.int(1, 9999);
    const broad = waves(salt, round, 34);
    const mid = waves(salt + 1, round, 15);
    const small = waves(salt + 2, round, 7);
    const woods = waves(salt + 3, round, 18);
    const phase = r.next() * 6.28;
    const turn = (Math.PI * 2) / round;
    const river = (u: number) =>
        deep * 0.63 + 7 * Math.sin(u * turn + phase) + 3.5 * Math.sin(u * turn * 3 + phase * 2);
    const heights = new Int16Array(across * deep);
    const taken = new Uint8Array(across * deep);
    const index = (u: number, v: number) => v * across + (((((u - (v & 1)) / 2) % across) + across) % across);

    const groundAt = (u: number, v: number): number => {
        const centre = river(u);
        const away = Math.abs(v - centre) - 5 - 2 * mid(u, 0);
        if (away < 0) return WATER_LEVEL - 1;
        if (v > centre)
            return WATER_LEVEL + 1 + Math.round(Math.min(1, away / 14) * (broad(u, v) * 3 + small(u, v) * 1.4));
        const climb = Math.min(1, away / 74);
        const hills = Math.min(1, away / 16) * (mid(u, v) * 2.4 + broad(u, v) * 2) + climb * 4;
        const ridge = Math.max(0, 1 - Math.abs(v - 13 - 9 * broad(u, 90)) / 30);
        const peaks =
            Math.pow(ridge, 1.25) *
            (7 + 25 * Math.pow(mid(u, 200) * 0.5 + broad(u, 300) * 0.65, 1.9)) *
            (0.8 + 0.35 * small(u, v));

        return WATER_LEVEL + 1 + Math.round(hills + peaks);
    };
    for (let v = 0; v < deep; v++) {
        for (let u = v & 1; u < round; u += 2) heights[index(u, v)] = groundAt(u, v);
        if (v % 10 === 0) yield;
    }

    /** Levels a plot of `w` by `d` columns whose back corner is `(x, y)`; returns the free height. */
    const flatten = (x: number, y: number, w: number, d: number): number => {
        const h = Math.max(WATER_LEVEL + 1, heights[index(x - y, x + y)]);
        for (let a = -1; a <= w; a++) {
            for (let b = -1; b <= d; b++) {
                const i = index(x + a - y - b, x + a + y + b);
                const under = a >= 0 && b >= 0 && a < w && b < d;
                if (under || heights[i] > h || (heights[i] >= WATER_LEVEL && a + b > 0)) heights[i] = h;
                taken[i] = 1;
            }
        }
        // Keep the view onto the front of the building open.
        for (let a = 0; a < w + 4; a++) {
            for (let b = 0; b < d + 4; b++) {
                const row = x + a + y + b;
                if (row < deep) taken[index(x + a - y - b, row)] = 1;
            }
        }

        return h + 1;
    };

    // Buildings first pick their plots, so that the ground can be poured around them.
    const builds: (() => void)[] = [];
    const place = (u: number, back: number, w: number, d: number, build: (x: number, y: number, z: number) => void) => {
        const v = Math.round(river(u) - back);
        const even = (u + v) & 1 ? u + 1 : u;
        const x = (even + v) / 2;
        const y = (v - even) / 2;
        const z = flatten(x, y, w, d);
        builds.push(() => build(x, y, z));
    };
    const start = r.int(0, round - 1);
    const homes = [
        [0, 17],
        [13, 24],
        [22, 15],
        [36, 21],
        [-16, 22],
        [96, 18],
        [110, 23],
        [6, 34],
        [48, 13],
        [84, 30],
        [122, 14],
        [152, 20],
    ];
    homes.forEach(([du, back], i) => {
        const across2 = r.chance(0.5);
        const long = r.int(4, 5);
        place(start + du, back, across2 ? 3 : long, across2 ? long : 3, (x, y, z) =>
            stamp.house(m, x, y, z, across2, long, 2, i % 3 === 1 ? K.cap : K.roof)
        );
    });
    place(start + 60, 26, 3, 4, (x, y, z) => stamp.windmill(m, x, y, z));
    place(start + 134, 34, 3, 3, (x, y, z) => stamp.keep(m, x, y, z, 7));
    place(start + 78, -12, 4, 3, (x, y, z) => stamp.house(m, x, y, z, false, 4, 2, K.cap));

    for (let v = 0; v < deep; v++) {
        for (let u = v & 1; u < round; u += 2) {
            const x = (u + v) / 2;
            const y = (v - u) / 2;
            const h = heights[index(u, v)];
            const wet = h < WATER_LEVEL;
            const near = Math.abs(v - river(u)) - 7;
            const rough = cellNoise(x, y, 1, salt);
            const snowline = 19 + rough * 3;
            const stony = 13 + rough * 3.5;
            for (let z = 0; z <= h; z++) {
                const depth = h - z;
                const skin =
                    h >= snowline ? K.snow : h >= stony ? K.stone : near < 1.6 + rough * 1.6 ? K.sand : K.grass;
                const kind =
                    depth === 0
                        ? skin
                        : h >= stony
                        ? (rough + z * 0.13) % 1 > 0.8
                            ? K.deep
                            : K.stone
                        : depth < 4
                        ? K.dirt
                        : K.stone;
                setBlock(m, x, y, z, kind);
            }
            if (wet) setBlock(m, x, y, WATER_LEVEL, K.water);
        }
        if (v % 10 === 0) yield;
    }
    builds.forEach((build) => build());

    // Two bridges cross the river along a grid line.
    [start + 8, start + 104].forEach((u) => {
        const v0 = Math.round(river(u));
        const x = Math.round((u + v0) / 2);
        for (let step = -9; step <= 9; step++) {
            const y = v0 - x + step;
            for (let w = 0; w < 2; w++) {
                const here = blockAt(m, x + w, y, WATER_LEVEL);
                if (here !== K.water) continue;
                setBlock(m, x + w, y, WATER_LEVEL + 1, K.planks);
                if (w === 0 && step % 4 === 0) {
                    setBlock(m, x + w, y, WATER_LEVEL + 2, K.fence);
                    setBlock(m, x + w, y, WATER_LEVEL + 3, K.lantern);
                }
                taken[index(x + w - y, x + w + y)] = 1;
            }
        }
    });

    // Boats keep to the middle of the river.
    [start + 46, start + 128, start + 170].forEach((u) => {
        const v = Math.round(river(u));
        const x = Math.floor((u + v) / 2);
        const y = v - x;
        if (blockAt(m, x, y, WATER_LEVEL) !== K.water || blockAt(m, x, y, WATER_LEVEL + 1)) return;
        setBlock(m, x, y, WATER_LEVEL + 1, K.boat);
        setBlock(m, x, y, WATER_LEVEL + 2, K.sail);
    });

    // Plants, lanterns and animals.
    const clear = (u: number, v: number, reach: number): boolean => {
        for (let dv = -reach; dv <= reach; dv++) {
            for (let du = -reach; du <= reach; du++) {
                if ((du + dv) & 1 || v + dv < 0 || v + dv >= deep) continue;
                if (taken[index(u + du, v + dv)] === 2) return false;
            }
        }

        return !taken[index(u, v)];
    };
    for (let v = 6; v < deep; v++) {
        if (v % 10 === 0) yield;
        for (let u = v & 1; u < round; u += 2) {
            const x = (u + v) / 2;
            const y = (v - u) / 2;
            const h = heights[index(u, v)];
            if (h < WATER_LEVEL || blockAt(m, x, y, h) !== K.grass || blockAt(m, x, y, h + 1)) continue;
            const chance = r.next();
            const bank = v > river(u);
            const density = woods(u, v);
            const forest = bank ? (density > 0.62 ? 0.12 : 0.012) : density > 0.56 ? 0.24 : 0.02;
            if (v > 16 && chance < forest && clear(u, v, 3)) {
                if (!bank && h > WATER_LEVEL + 3) stamp.pine(m, r, x, y, h + 1, r.chance(0.35), h > 14);
                else stamp.roundTree(m, r, x, y, h + 1, r.chance(0.12), small(u, v + 70) > 0.6);
                taken[index(u, v)] = 2;
            } else if (v > river(u) - 34) {
                const n = r.next();
                // Flowers grow in patches, sheep and lanterns are rare.
                const patch = small(u, v + 300) > 0.66;
                const kind =
                    n < (patch ? 0.17 : 0.006)
                        ? K.flower
                        : n < 0.36 && n > 0.31
                        ? K.tuft
                        : n > 0.994
                        ? K.sheep
                        : n > 0.985
                        ? K.bush
                        : 0;
                if (kind) setBlock(m, x, y, h + 1, kind);
                else if (n > 0.98) {
                    setBlock(m, x, y, h + 1, K.fence);
                    setBlock(m, x, y, h + 2, K.lantern);
                }
            }
        }
    }

    return m;
}

/**
 * Builds a wide valley that repeats sideways without a seam: snowy mountains at the back, wooded hills, a
 * village by a river with a bridge and boats, and meadows in front.
 *
 * `width` is the number of columns per row (64 to 160); on screen one repeat is `width * 4` half block
 * widths, that is `2 * width * unit` pixels.
 */
export const makeLandscape = (seed: string, width = 96): VoxelModel => {
    const work = growLandscape(seed, width);
    let step = work.next();
    while (!step.done) step = work.next();

    return step.value;
};

/** Builds a small flat cloud out of white blocks. */
export const makeCloud = (seed: string): VoxelModel => {
    const r = createRandom(`cloud:${seed}`);
    const m: VoxelModel = {
        shape: 'island',
        across: SIDE,
        deep: SIDE * 2 - 1,
        tall: 3,
        cells: new Uint8Array(SIDE * SIDE * 3),
        ground: 0,
        palette: BASE,
        biome: 'cloud',
        smoke: [],
    };
    // Puffs line up along the screen's horizontal, so clouds are wide and flat.
    const puffs = r.int(3, 4);
    for (let i = 0; i < puffs; i++) {
        const along = Math.round((i - (puffs - 1) / 2) * 3);
        const reach = i === 0 || i === puffs - 1 ? 1.5 : r.int(2, 3);
        for (let y = 0; y < SIDE; y++) {
            for (let x = 0; x < SIDE; x++) {
                const d = Math.hypot(x - MID - along, y - MID + along);
                if (d <= reach) setBlock(m, x, y, 0, K.snow);
                if (d <= reach - 1.2) setBlock(m, x, y, 1, K.snow);
            }
        }
    }

    return m;
};
