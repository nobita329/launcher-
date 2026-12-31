// Turns the data of a region into pixels: block colours, tinted by biome, with optional relief shading.
import { blockColor } from '../lib/blockColors.js';
import { BIOME_SIZE, NO_BLOCK, REGION_SIZE } from './region.js';
// Grass and leaves take their colour from the biome. First matching word wins.
const TINTS = [
    [/badlands/, [144, 129, 77], [158, 129, 77]],
    [/savanna|desert/, [178, 170, 82], [160, 152, 46]],
    [/mangrove|swamp/, [106, 112, 57], [98, 108, 48]],
    [/jungle/, [82, 166, 56], [48, 142, 22]],
    [/cherry|meadow/, [122, 178, 92], [104, 158, 62]],
    [/pale_garden/, [120, 130, 112], [128, 138, 118]],
    [/dark_forest/, [76, 124, 46], [54, 104, 26]],
    [/snowy|frozen|ice_|grove|peaks|slopes/, [122, 164, 134], [96, 138, 104]],
    [/taiga|windswept|stony/, [112, 154, 106], [92, 136, 86]],
    [/birch/, [120, 166, 84], [102, 148, 66]],
    [/forest/, [104, 162, 68], [72, 134, 34]],
    [/mushroom/, [84, 168, 62], [62, 146, 32]],
];
const PLAINS = [
    [126, 168, 78],
    [92, 142, 42],
];
const WATERS = [
    [/swamp/, [88, 104, 84]],
    [/warm_ocean/, [58, 168, 206]],
    [/lukewarm/, [62, 146, 214]],
    [/frozen|snowy|cold/, [58, 92, 190]],
];
const WATER = [56, 112, 204];
const GRASS = /^(grass_block|short_grass|tall_grass|fern|large_fern|bush|sugar_cane)$/;
const FOLIAGE = /^(oak|jungle|acacia|dark_oak|mangrove)_leaves$|^vine$/;
const WET = /^(water|seagrass|tall_seagrass|kelp|kelp_plant|bubble_column)$/;
/** Colour of a block seen from above in a biome (both without "minecraft:"; an empty biome means unknown). */
export const tintedColor = (block, biome) => {
    if (WET.test(block)) {
        const match = WATERS.find(([pattern]) => pattern.test(biome));
        return match ? match[1] : WATER;
    }
    const grass = GRASS.test(block);
    if (!grass && !FOLIAGE.test(block))
        return blockColor(block);
    const match = TINTS.find(([pattern]) => pattern.test(biome));
    if (match)
        return grass ? match[1] : match[2];
    return grass ? PLAINS[0] : PLAINS[1];
};
/**
 * Paints a region as 512 x 512 RGBA pixels; columns without a block stay transparent. With `relief` slopes that face
 * north-west are lit and the others fall into shade, and higher ground is slightly brighter. Water always darkens
 * with its depth.
 */
export const paintRegion = (region, relief) => {
    const { blocks, heights, depths, biomes, names, biomeNames } = region;
    const size = REGION_SIZE;
    const pixels = new Uint8ClampedArray(size * size * 4);
    const colors = [];
    const biomeCount = biomeNames.length + 1;
    for (let z = 0; z < size; z++) {
        for (let x = 0; x < size; x++) {
            const pixel = z * size + x;
            const id = blocks[pixel];
            if (id === NO_BLOCK)
                continue;
            const biome = biomes[(z >> 2) * BIOME_SIZE + (x >> 2)];
            const known = biome < biomeNames.length;
            const key = id * biomeCount + (known ? biome + 1 : 0);
            let color = colors[key];
            if (!color)
                colors[key] = color = tintedColor(names[id] || '', known ? biomeNames[biome] : '');
            let light = 1;
            const depth = depths[pixel];
            if (depth > 0) {
                light = 1.08 - Math.min(0.5, Math.sqrt(depth) * 0.085);
            }
            else if (relief) {
                const here = heights[pixel];
                const at = (other) => (blocks[other] === NO_BLOCK ? here : heights[other]);
                const west = x > 0 ? at(pixel - 1) : here;
                const east = x < size - 1 ? at(pixel + 1) : here;
                const north = z > 0 ? at(pixel - size) : here;
                const south = z < size - 1 ? at(pixel + size) : here;
                const slope = Math.max(-5, Math.min(5, east - west + (south - north)));
                light = 1 + slope * 0.065 + Math.max(-0.16, Math.min(0.14, (here - 72) * 0.0016));
            }
            const out = pixel * 4;
            pixels[out] = color[0] * light;
            pixels[out + 1] = color[1] * light;
            pixels[out + 2] = color[2] * light;
            pixels[out + 3] = 255;
        }
    }
    return pixels;
};
/** What the map knows about one column of a region, or null where nothing was generated. */
export const columnAt = (region, x, z) => {
    const localX = ((x % REGION_SIZE) + REGION_SIZE) % REGION_SIZE;
    const localZ = ((z % REGION_SIZE) + REGION_SIZE) % REGION_SIZE;
    const pixel = localZ * REGION_SIZE + localX;
    if (region.blocks[pixel] === NO_BLOCK)
        return null;
    const biome = region.biomes[(localZ >> 2) * BIOME_SIZE + (localX >> 2)];
    return {
        block: region.names[region.blocks[pixel]] || 'air',
        y: region.heights[pixel],
        biome: biome < region.biomeNames.length ? region.biomeNames[biome] : null,
        depth: region.depths[pixel],
    };
};
