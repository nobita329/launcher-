const exact = {
    grass_block: [112, 160, 70],
    short_grass: [108, 156, 68],
    tall_grass: [104, 152, 66],
    fern: [96, 146, 66],
    large_fern: [96, 146, 66],
    dirt: [134, 96, 67],
    coarse_dirt: [119, 85, 59],
    rooted_dirt: [144, 103, 76],
    dirt_path: [148, 121, 65],
    farmland: [110, 75, 45],
    podzol: [91, 63, 24],
    mycelium: [111, 98, 101],
    mud: [60, 57, 60],
    clay: [160, 166, 179],
    gravel: [131, 127, 126],
    sand: [219, 207, 163],
    red_sand: [190, 102, 33],
    sandstone: [216, 203, 155],
    red_sandstone: [186, 99, 29],
    stone: [125, 125, 125],
    cobblestone: [127, 127, 127],
    mossy_cobblestone: [110, 118, 94],
    andesite: [136, 136, 136],
    diorite: [188, 188, 188],
    granite: [149, 103, 85],
    deepslate: [80, 80, 82],
    tuff: [108, 109, 102],
    calcite: [223, 224, 220],
    dripstone_block: [134, 107, 92],
    bedrock: [85, 85, 85],
    obsidian: [20, 18, 29],
    water: [63, 118, 228],
    seagrass: [58, 112, 214],
    kelp: [58, 112, 214],
    lava: [207, 92, 15],
    magma_block: [142, 63, 31],
    ice: [145, 183, 253],
    packed_ice: [141, 180, 250],
    blue_ice: [116, 167, 253],
    snow: [249, 254, 254],
    snow_block: [249, 254, 254],
    powder_snow: [248, 253, 253],
    moss_block: [89, 109, 45],
    moss_carpet: [89, 109, 45],
    lily_pad: [32, 128, 48],
    sugar_cane: [148, 192, 101],
    cactus: [85, 127, 43],
    bamboo: [93, 144, 19],
    vine: [69, 110, 35],
    pumpkin: [198, 118, 24],
    melon: [111, 144, 30],
    hay_block: [166, 139, 12],
    wheat: [166, 151, 73],
    netherrack: [97, 38, 38],
    soul_sand: [81, 62, 50],
    soul_soil: [75, 57, 46],
    basalt: [73, 72, 77],
    blackstone: [42, 36, 41],
    glowstone: [171, 131, 84],
    crimson_nylium: [130, 31, 31],
    warped_nylium: [43, 114, 101],
    end_stone: [219, 222, 158],
    purpur_block: [169, 125, 169],
    chorus_plant: [93, 57, 93],
    chorus_flower: [151, 120, 151],
    glass: [175, 213, 219],
    bricks: [150, 97, 83],
    stone_bricks: [122, 121, 122],
    torch: [255, 216, 0],
    cobweb: [228, 233, 234],
    spawner: [36, 46, 62],
    rail: [125, 111, 87],
};
const dyes = {
    white: [234, 236, 237],
    orange: [240, 118, 19],
    magenta: [189, 68, 179],
    light_blue: [58, 175, 217],
    yellow: [248, 198, 39],
    lime: [112, 185, 25],
    pink: [237, 141, 172],
    gray: [62, 68, 71],
    light_gray: [142, 142, 134],
    cyan: [21, 137, 145],
    purple: [121, 42, 172],
    blue: [53, 57, 157],
    brown: [114, 71, 40],
    green: [84, 109, 27],
    red: [160, 39, 34],
    black: [20, 21, 25],
};
const woods = {
    oak: [162, 130, 78],
    spruce: [114, 84, 48],
    birch: [192, 175, 121],
    jungle: [160, 115, 80],
    acacia: [168, 90, 50],
    dark_oak: [66, 43, 20],
    mangrove: [117, 54, 48],
    cherry: [226, 178, 172],
    pale_oak: [222, 213, 211],
    bamboo: [193, 173, 80],
    crimson: [101, 48, 70],
    warped: [43, 104, 99],
};
const leaves = {
    oak: [59, 122, 24],
    spruce: [55, 91, 55],
    birch: [96, 135, 62],
    jungle: [48, 128, 16],
    acacia: [86, 124, 26],
    dark_oak: [44, 98, 18],
    mangrove: [70, 115, 28],
    cherry: [229, 172, 194],
    azalea: [90, 114, 44],
    flowering_azalea: [110, 112, 78],
    pale_oak: [116, 124, 113],
};
const cache = new Map();
const derive = (name) => {
    if (name in exact)
        return exact[name];
    if (name.endsWith('_leaves'))
        return leaves[name.slice(0, -7)] || [60, 120, 30];
    for (const dye of ['light_blue', 'light_gray', ...Object.keys(dyes)]) {
        if (name.startsWith(`${dye}_`))
            return dyes[dye];
    }
    for (const wood of ['dark_oak', 'pale_oak', ...Object.keys(woods)]) {
        if (name.startsWith(`${wood}_`) || name.startsWith(`stripped_${wood}_`)) {
            const base = woods[wood];
            return /_(log|wood|stem|hyphae)$/.test(name) ? [base[0] * 0.7, base[1] * 0.7, base[2] * 0.7] : base;
        }
    }
    if (/copper/.test(name))
        return /oxidized|weathered/.test(name) ? [82, 162, 132] : [192, 107, 79];
    if (/deepslate/.test(name))
        return [80, 80, 82];
    if (/_ore$/.test(name))
        return [118, 118, 118];
    if (/sandstone/.test(name))
        return name.includes('red') ? [186, 99, 29] : [216, 203, 155];
    if (/terracotta/.test(name))
        return [152, 94, 67];
    if (/concrete|wool|carpet|glass|bed$|banner|shulker/.test(name))
        return [150, 150, 150];
    if (/nether_brick/.test(name))
        return [44, 21, 26];
    if (/quartz/.test(name))
        return [235, 229, 222];
    if (/prismarine/.test(name))
        return [99, 156, 151];
    if (/amethyst/.test(name))
        return [133, 97, 191];
    if (/mushroom/.test(name))
        return name.includes('red') ? [200, 46, 45] : [149, 111, 81];
    if (/coral/.test(name))
        return [200, 90, 130];
    if (/sculk/.test(name))
        return [12, 29, 36];
    if (/snow/.test(name))
        return [249, 254, 254];
    if (/ice/.test(name))
        return [145, 183, 253];
    if (/water|bubble/.test(name))
        return exact.water;
    if (/lava|fire/.test(name))
        return exact.lava;
    if (/sapling|flower|tulip|orchid|allium|bluet|daisy|poppy|dandelion|lilac|peony|rose|bush|roots|sprouts|petals|grass|fern|crop|carrots|potatoes|beetroots|stem|vines|lichen|dripleaf|leaf/.test(name))
        return [100, 150, 60];
    if (/stone|brick|slab|stairs|wall|andesite|diorite|granite|tuff|basalt|iron|anvil|cauldron|hopper/.test(name))
        return [125, 125, 125];
    if (/gold/.test(name))
        return [246, 208, 61];
    if (/diamond/.test(name))
        return [98, 237, 228];
    if (/emerald/.test(name))
        return [42, 176, 67];
    if (/redstone/.test(name))
        return [175, 24, 5];
    if (/lapis/.test(name))
        return [30, 67, 140];
    if (/coal/.test(name))
        return [16, 15, 15];
    if (/plank|fence|door|sign|chest|barrel|table|shelf|ladder|log|wood/.test(name))
        return woods.oak;
    if (/dirt|mud|soil/.test(name))
        return exact.dirt;
    if (/sand/.test(name))
        return exact.sand;
    return [140, 140, 150];
};
export const blockColor = (name) => {
    let color = cache.get(name);
    if (!color) {
        color = derive(name);
        cache.set(name, color);
    }
    return color;
};
/** "grass_block" becomes "Grass block". */
export const blockLabel = (name) => {
    const text = name.replace(/_/g, ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
};
