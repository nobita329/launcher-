/**
 * The vocabulary of the voxel art engine: block kinds, seeded randomness and the voxel model with its accessors.
 * Everything here is pure data and arithmetic, so it runs the same in a browser and in a test.
 */

/** An sRGB colour, each channel 0 to 255. */
export type Rgb = [number, number, number];

/** Kinds from 1 up to this number are full opaque cubes: they hide neighbours and cast shadows. */
export const LAST_SOLID = 39;

/** Every block kind. Numbers up to `LAST_SOLID` are full cubes, the rest are small shapes inside one cell. */
export const K = {
    air: 0,
    grass: 1,
    dirt: 2,
    stone: 3,
    deep: 4,
    sand: 5,
    sandstone: 6,
    snow: 7,
    log: 8,
    planks: 9,
    wall: 10,
    roof: 11,
    leaves: 12,
    leavesAlt: 13,
    basalt: 14,
    clayA: 15,
    clayB: 16,
    clayC: 17,
    clayD: 18,
    cap: 19,
    stem: 20,
    path: 21,
    brick: 22,
    ore: 23,
    window: 24,
    door: 25,
    trim: 26,
    soil: 27,
    moss: 28,
    beacon: 29,
    capSpot: 30,
    ember: 31,
    ice: 32,
    trimWindow: 33,
    brickWindow: 34,
    bloom: 35,

    water: 40,
    fall: 41,
    lava: 42,
    lavaFall: 43,
    lantern: 44,
    fence: 45,
    flower: 46,
    toadstool: 47,
    cactus: 48,
    crystal: 49,
    crystalSmall: 50,
    sheep: 51,
    bush: 52,
    crop: 53,
    snowLayer: 54,
    flag: 55,
    campfire: 56,
    roofSlab: 57,
    boat: 58,
    sail: 59,
    tuft: 60,
    chimney: 61,
    frondX: 62,
    frondY: 63,
    trunk: 64,
    reed: 65,
    bladeV: 66,
    bladeH: 67,
    hub: 68,
    glowcap: 69,
} as const;

/** True when the kind is a full opaque cube. */
export const isSolid = (kind: number): boolean => kind > 0 && kind <= LAST_SOLID;

/** True for any liquid cell. */
export const isLiquid = (kind: number): boolean => kind >= K.water && kind <= K.lavaFall;

/** Turns any text into a 32 bit unsigned number (FNV-1a with a final mix). */
export const hashText = (text: string): number => {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
        h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);

    return (h ^ (h >>> 16)) >>> 0;
};

/** A stable pseudo random number from 0 to 1 for a grid position. */
export const cellNoise = (x: number, y: number, z: number, salt = 0): number => {
    let h = Math.imul(x + 1013, 374761393) ^ Math.imul(y + 2027, 668265263) ^ Math.imul(z + 41 + salt * 97, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);

    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** A seeded random source. */
export interface Random {
    /** The next number, 0 up to but not including 1. */
    next: () => number;
    /** A whole number from `min` to `max`, both included. */
    int: (min: number, max: number) => number;
    /** True with the given probability. */
    chance: (probability: number) => boolean;
    /** One entry of a non-empty list. */
    pick: <T>(list: readonly T[]) => T;
}

/** Creates a random source (mulberry32) that always gives the same numbers for the same text. */
export const createRandom = (seed: string): Random => {
    let a = hashText(seed);
    const next = () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    return {
        next,
        int: (min, max) => min + Math.floor(next() * (max - min + 1)),
        chance: (probability) => next() < probability,
        pick: (list) => list[Math.floor(next() * list.length)],
    };
};

/** The colours that differ from one model to the next. */
export interface Palette {
    grass: Rgb;
    dirt: Rgb;
    stone: Rgb;
    deep: Rgb;
    sand: Rgb;
    leaves: Rgb;
    leavesAlt: Rgb;
    log: Rgb;
    wall: Rgb;
    roof: Rgb;
    trim: Rgb;
    cap: Rgb;
    ore: Rgb;
    crystal: Rgb;
    water: Rgb;
    flower: Rgb;
    flag: Rgb;
}

/**
 * A voxel model. An `island` is a square of `across` by `across` columns. A `strip` is a band that repeats
 * sideways on screen: `across` columns per row and `deep` rows from the back to the front, where moving
 * `across` steps along (+x, -y) lands on the same column again.
 */
export interface VoxelModel {
    shape: 'island' | 'strip';
    across: number;
    deep: number;
    tall: number;
    cells: Uint8Array;
    /** Height index of the ground surface around which the model is built. */
    ground: number;
    palette: Palette;
    biome: string;
    /** Chimney tops where smoke may rise. */
    smoke: [number, number, number][];
}

const columnIndex = (model: VoxelModel, x: number, y: number): number => {
    if (model.shape === 'island') {
        return x < 0 || y < 0 || x >= model.across || y >= model.across ? -1 : y * model.across + x;
    }
    const v = x + y;
    if (v < 0 || v >= model.deep) return -1;
    let c = (x - y - (v & 1)) / 2;
    c %= model.across;
    if (c < 0) c += model.across;

    return v * model.across + c;
};

/** The block kind at a position; positions outside the model are air. */
export const blockAt = (model: VoxelModel, x: number, y: number, z: number): number => {
    if (z < 0 || z >= model.tall) return 0;
    const column = columnIndex(model, x, y);

    return column < 0 ? 0 : model.cells[column * model.tall + z];
};

/** Writes a block; positions outside the model are ignored. */
export const setBlock = (model: VoxelModel, x: number, y: number, z: number, kind: number): void => {
    if (z < 0 || z >= model.tall) return;
    const column = columnIndex(model, x, y);
    if (column >= 0) model.cells[column * model.tall + z] = kind;
};

/** Height index just above the topmost full cube or liquid of a column, 0 when the column is empty. */
export const surfaceOf = (model: VoxelModel, x: number, y: number): number => {
    for (let z = model.tall - 1; z >= 0; z--) {
        const kind = blockAt(model, x, y, z);
        if (isSolid(kind) || isLiquid(kind)) return z + 1;
    }

    return 0;
};
