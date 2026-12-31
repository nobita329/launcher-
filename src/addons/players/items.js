// Items as they sit in player files. Reads both layouts: "tag" with capital Count (up to 1.20.4) and
// "components" with lower-case count (1.20.5 and newer). Works on plain values from toPlain().
import { prettyId } from '../lib/format.js';
const bare = (id) => id.replace(/^[a-z0-9_.-]+:/, '');
const KINDS = [
    [/_pickaxe$/, 'pickaxe'],
    [/_sword$|^mace$|_spear$/, 'sword'],
    [/_axe$/, 'axe'],
    [/_shovel$/, 'shovel'],
    [/_hoe$/, 'hoe'],
    [/^(cross)?bow$/, 'bow'],
    [/^trident$/, 'trident'],
    [/^shield$/, 'shield'],
    [/_helmet$|_head$|_skull$|^carved_pumpkin$/, 'helmet'],
    [/_chestplate$/, 'chestplate'],
    [/_leggings$/, 'leggings'],
    [/_boots$/, 'boots'],
    [/^elytra$/, 'wings'],
    [
        /^(cooked_|raw_|baked_)?(beef|porkchop|mutton|chicken|rabbit|cod|salmon|potato)$|^(golden_|enchanted_golden_)?(apple|carrot)$|^(bread|cookie|cake|pumpkin_pie|melon_slice|sweet_berries|glow_berries|beetroot|dried_kelp|tropical_fish|honey_bottle|rotten_flesh|spider_eye|chorus_fruit)$|_stew$|_soup$/,
        'food',
    ],
    [
        /torch$|lantern$|^campfire$|^soul_campfire$|^glowstone$|^flint_and_steel$|^fire_charge$|_candle$|^candle$/,
        'torch',
    ],
    [/bucket$/, 'bucket'],
    [/potion$|^experience_bottle$|^glass_bottle$|^dragon_breath$|^ominous_bottle$/, 'potion'],
    [/book$|^paper$|^map$|^filled_map$|_smithing_template$|_banner_pattern$|^name_tag$/, 'book'],
    [
        /^(diamond|emerald|lapis_lazuli|amethyst_shard|quartz|coal|charcoal|redstone|glowstone_dust|echo_shard|prismarine_crystals|nether_star|netherite_scrap)$|^raw_(iron|gold|copper)$/,
        'gem',
    ],
    [/_ingot$|_nugget$|^brick$|^nether_brick$/, 'ingot'],
    [/arrow$|^firework_rocket$/, 'arrow'],
    [
        /^ender_(pearl|eye)$|_egg$|^egg$|^snowball$|^slime_ball$|^magma_cream$|^wind_charge$|^totem_of_undying$|^heart_of_the_sea$|^clock$|compass$|^music_disc/,
        'orb',
    ],
    [/shulker_box$|chest$|^barrel$|bundle$|^hopper$/, 'box'],
    [
        /_sapling$|_seeds$|^wheat$|_flower$|^(poppy|dandelion|sugar_cane|bamboo|cactus|kelp|vine|lily_pad|fern|nether_wart)$|_leaves$|_tulip$|_mushroom$/,
        'plant',
    ],
    [
        /^(shears|fishing_rod|spyglass|brush|lead|saddle|stick|blaze_rod|breeze_rod|bone|string|flint|carrot_on_a_stick|goat_horn|recovery_compass)$|_horse_armor$/,
        'tool',
    ],
    [
        /_(block|bricks?|planks|log|wood|stem|hyphae|ore|slab|stairs|wall|fence|fence_gate|door|trapdoor|wool|carpet|concrete|concrete_powder|terracotta|glass|glass_pane|stone|sandstone|deepslate|bed|pressure_plate|button|sign|rail)$|^(stone|dirt|coarse_dirt|cobblestone|sand|red_sand|gravel|grass_block|deepslate|cobbled_deepslate|granite|diorite|andesite|tuff|calcite|obsidian|crying_obsidian|netherrack|end_stone|bedrock|clay|glass|ice|packed_ice|blue_ice|snow|crafting_table|furnace|blast_furnace|smoker|anvil|tnt|beacon|bookshelf|ladder|scaffolding|sponge|rail|piston|sticky_piston|observer|dispenser|dropper|repeater|comparator|lever|enchanting_table|brewing_stand|conduit|spawner|soul_sand|soul_soil|magma_block|basalt|blackstone|prismarine|dripstone_block|moss_block|mud|cobweb)$/,
        'block',
    ],
];
/** The drawing used for an item id. */
export const kindOf = (id) => {
    const key = bare(id);
    const found = KINDS.find(([pattern]) => pattern.test(key));
    return found ? found[1] : 'misc';
};
/** The colour family of an item: by material first, then by what it is. */
export const toneOf = (id, kind = kindOf(id)) => {
    const key = bare(id);
    if (/diamond|prismarine|warped|turtle|heart_of_the_sea/.test(key))
        return 'teal';
    if (/emerald|slime|moss|lime|green|leaves|sapling|cactus|bamboo|ender_pearl|ender_eye/.test(key))
        return 'ok';
    if (/redstone|nether_brick|crimson|tnt|^red_|beetroot|sweet_berries|totem/.test(key))
        return 'bad';
    if (/^golden_|^gold_|_gold$|glow|torch|lantern|campfire|blaze|honey|^bow$|hay_block/.test(key))
        return 'warn';
    if (/lapis|water|_ice$|^ice$|^blue_|light_blue|cyan/.test(key))
        return 'info';
    if (/amethyst|purpur|chorus|shulker|purple|magenta|^elytra$|echo_shard|sculk|dragon/.test(key))
        return 'violet';
    if (/oak|birch|spruce|jungle|acacia|mangrove|cherry|wooden_|leather_|planks|chest$|barrel|dirt|copper/.test(key)) {
        return 'wood';
    }
    if (kind === 'potion')
        return 'violet';
    if (kind === 'food' || kind === 'tool')
        return 'wood';
    if (kind === 'plant')
        return 'ok';
    return 'neutral';
};
const LABELS = {
    pickaxe: 'Pick',
    helmet: 'Helm',
    chestplate: 'Chest',
    leggings: 'Legs',
    cobblestone: 'Cobble',
    planks: 'Plank',
    stairs: 'Stair',
    deepslate: 'Slate',
    netherrack: 'Rack',
    porkchop: 'Pork',
};
const labelOf = (id) => {
    const words = bare(id).split('_').filter(Boolean);
    const last = words[words.length - 1] || '?';
    const text = LABELS[last] || (last.length < 3 && words.length > 1 ? words[words.length - 2] : last);
    return (text.charAt(0).toUpperCase() + text.slice(1)).slice(0, 6);
};
const TOOL_WEAR = {
    wooden: 59,
    golden: 32,
    stone: 131,
    copper: 190,
    iron: 250,
    diamond: 1561,
    netherite: 2031,
};
const ARMOUR_WEAR = {
    leather: 5,
    golden: 7,
    copper: 11,
    chainmail: 15,
    iron: 15,
    turtle: 25,
    diamond: 33,
    netherite: 37,
};
const ARMOUR_PART = { helmet: 11, chestplate: 16, leggings: 15, boots: 13 };
const OTHER_WEAR = {
    bow: 384,
    crossbow: 465,
    trident: 250,
    shield: 336,
    elytra: 432,
    mace: 500,
    fishing_rod: 64,
    shears: 238,
    flint_and_steel: 64,
    brush: 64,
    carrot_on_a_stick: 25,
    warped_fungus_on_a_stick: 100,
};
/** Uses an item has when new, or null for items that do not wear out (or that we do not know). */
export const maxDamageOf = (id) => {
    const key = bare(id);
    if (OTHER_WEAR[key])
        return OTHER_WEAR[key];
    const match = /^([a-z]+)_([a-z]+)$/.exec(key);
    if (!match)
        return null;
    if (ARMOUR_PART[match[2]] && ARMOUR_WEAR[match[1]])
        return ARMOUR_PART[match[2]] * ARMOUR_WEAR[match[1]];
    if (/^(sword|pickaxe|axe|shovel|hoe|spear)$/.test(match[2]))
        return TOOL_WEAR[match[1]] || null;
    return null;
};
/** Plain text of a text component: a JSON string, a bare string, an object with text/extra, or a list of those. */
export const plainText = (value, depth = 0) => {
    if (depth > 8 || value === null || value === undefined)
        return '';
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (depth < 2 && /^["[{]/.test(trimmed)) {
            try {
                return plainText(JSON.parse(trimmed), depth + 2);
            }
            catch (error) {
                // Not JSON after all: an ordinary name that starts with a bracket or quote.
            }
        }
        return value.replace(/\u00a7./g, '');
    }
    if (Array.isArray(value))
        return value.map((part) => plainText(part, depth + 2)).join('');
    if (typeof value === 'object') {
        const own = value.text !== undefined ? value.text : value[''] !== undefined ? value[''] : value.translate;
        return (own === undefined ? '' : String(own)) + (value.extra ? plainText(value.extra, depth + 2) : '');
    }
    return String(value);
};
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const SINGLE_LEVEL = /^(mending|silk_touch|infinity|flame|channeling|multishot|aqua_affinity|binding_curse|vanishing_curse)$/;
const enchantment = (id, level) => {
    const key = bare(String(id));
    const value = Number(level) || 1;
    const name = prettyId(key);
    return {
        id: key,
        text: SINGLE_LEVEL.test(key) && value === 1 ? name : `${name} ${ROMAN[value] || value}`,
    };
};
const enchantmentsOf = (source) => {
    if (!source || typeof source !== 'object')
        return [];
    if (Array.isArray(source)) {
        return source
            .filter((entry) => entry && typeof entry === 'object' && entry.id !== undefined)
            .map((entry) => enchantment(entry.id, entry.lvl));
    }
    const levels = source.levels && typeof source.levels === 'object' ? source.levels : source;
    return Object.keys(levels)
        .filter((key) => typeof levels[key] === 'number')
        .map((key) => enchantment(key, levels[key]));
};
const contentsOf = (list) => {
    if (!Array.isArray(list))
        return [];
    const totals = new Map();
    list.slice(0, 64).forEach((entry) => {
        const item = entry && typeof entry === 'object' && entry.item ? entry.item : entry;
        if (!item || typeof item.id !== 'string')
            return;
        const name = prettyId(item.id);
        totals.set(name, (totals.get(name) || 0) + (Number(item.count ?? item.Count) || 1));
    });
    return Array.from(totals, ([name, count]) => ({ name, count }));
};
/** Reads one item. Null for an empty slot or something that is not an item. */
export const readItem = (raw, slot) => {
    if (!raw || typeof raw !== 'object' || (typeof raw.id !== 'string' && typeof raw.id !== 'number'))
        return null;
    const id = String(raw.id);
    if (bare(id) === 'air')
        return null;
    const count = Number(raw.count ?? raw.Count ?? 1);
    if (!(count > 0))
        return null;
    const tag = raw.tag && typeof raw.tag === 'object' ? raw.tag : {};
    const components = {};
    if (raw.components && typeof raw.components === 'object') {
        Object.keys(raw.components).forEach((key) => (components[bare(key)] = raw.components[key]));
    }
    const enchantments = [
        ...enchantmentsOf(components.enchantments || tag.Enchantments || tag.ench),
        ...enchantmentsOf(components.stored_enchantments || tag.StoredEnchantments),
    ];
    const damage = Number(components.damage ?? tag.Damage ?? 0) || 0;
    const limit = Number(components.max_damage) || maxDamageOf(id);
    const worn = damage > 0 && !!limit;
    const left = limit ? Math.max(0, limit - damage) : 0;
    const custom = plainText(components.custom_name ?? (tag.display && tag.display.Name)).slice(0, 80);
    const kind = kindOf(id);
    return {
        slot: slot !== undefined ? slot : raw.Slot === undefined ? -1 : Number(raw.Slot),
        id,
        name: prettyId(id),
        customName: custom || null,
        count,
        enchantments,
        condition: worn ? left / limit : null,
        durability: worn ? `${left.toLocaleString('en-US')} of ${limit.toLocaleString('en-US')}` : null,
        unbreakable: components.unbreakable !== undefined || !!tag.Unbreakable,
        contents: contentsOf(components.container ||
            components.bundle_contents ||
            (tag.BlockEntityTag && tag.BlockEntityTag.Items) ||
            tag.Items),
        kind,
        tone: toneOf(id, kind),
        label: labelOf(id),
    };
};
const fill = (size, list) => {
    const slots = new Array(size).fill(null);
    if (Array.isArray(list)) {
        list.slice(0, 256).forEach((raw) => {
            const item = readItem(raw);
            if (item && item.slot >= 0 && item.slot < size)
                slots[item.slot] = item;
        });
    }
    return slots;
};
/**
 * Sorts what a player carries into slots. Armour and the off-hand come from the "equipment" compound of newer
 * versions, or from the special slot numbers (100 to 103 and -106) of older ones.
 */
export const readBelongings = (player) => {
    const inventory = Array.isArray(player.Inventory) ? player.Inventory.slice(0, 256) : [];
    const equipment = player.equipment && typeof player.equipment === 'object' ? player.equipment : {};
    const special = (slot, key) => readItem(equipment[key], slot) || readItem(inventory.find((raw) => raw && Number(raw.Slot) === slot));
    return {
        main: fill(36, inventory),
        armour: {
            head: special(103, 'head'),
            chest: special(102, 'chest'),
            legs: special(101, 'legs'),
            feet: special(100, 'feet'),
        },
        offhand: special(-106, 'offhand'),
        ender: fill(27, player.EnderItems),
    };
};
