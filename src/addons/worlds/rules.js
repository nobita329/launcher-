// What the well-known game rules do. The list of rules itself always comes from the world; this file only
// adds a group and a sentence, under both the old (camelCase) and the new (snake_case) names.
export const RULE_GROUPS = ['Players', 'Mobs', 'World', 'Drops', 'Chat and commands', 'Other'];
const table = [
    ['Players', 'keepInventory|keep_inventory', 'Players keep their items and levels when they die.'],
    [
        'Players',
        'naturalRegeneration|natural_health_regeneration',
        'Health comes back on its own when players are well fed.',
    ],
    ['Players', 'doImmediateRespawn|immediate_respawn', 'Skip the death screen and respawn at once.'],
    [
        'Players',
        'playersSleepingPercentage|players_sleeping_percentage',
        'Share of players that must sleep to skip the night, in percent.',
    ],
    ['Players', 'spawnRadius|respawn_radius', 'How far from the world spawn new players may appear, in blocks.'],
    ['Players', 'pvp', 'Players can damage each other.'],
    ['Players', 'fallDamage|fall_damage', 'Players take damage from falling.'],
    ['Players', 'fireDamage|fire_damage', 'Players take damage from fire and lava.'],
    ['Players', 'drowningDamage|drowning_damage', 'Players take damage when they run out of air.'],
    ['Players', 'freezeDamage|freeze_damage', 'Players take damage in powder snow.'],
    ['Players', 'doLimitedCrafting|limited_crafting', 'Players can only craft recipes they have unlocked.'],
    [
        'Players',
        'enderPearlsVanishOnDeath|ender_pearls_vanish_on_death',
        'Thrown ender pearls disappear when their owner dies.',
    ],
    ['Players', 'spectatorsGenerateChunks|spectators_generate_chunks', 'Spectators create new terrain as they fly.'],
    ['Players', 'locatorBar|locator_bar', 'Show the direction of other players on the locator bar.'],
    [
        'Players',
        'allowEnteringNetherUsingPortals|allow_entering_nether_using_portals',
        'Portals take players to the Nether.',
    ],
    [
        'Players',
        'playersNetherPortalDefaultDelay|players_nether_portal_default_delay',
        'Ticks a player stands in a portal before travelling.',
    ],
    [
        'Players',
        'playersNetherPortalCreativeDelay|players_nether_portal_creative_delay',
        'The same delay for players in creative mode, in ticks.',
    ],
    ['Players', 'disableElytraMovementCheck', 'Turn off the speed check for elytra flight.'],
    ['Players', 'elytra_movement_check', 'Check the speed of players who fly with an elytra.'],
    ['Players', 'disablePlayerMovementCheck', 'Turn off the speed check for walking players.'],
    ['Players', 'player_movement_check', 'Check the speed of moving players.'],
    ['Mobs', 'doMobSpawning|spawn_mobs', 'Animals and monsters appear on their own.'],
    ['Mobs', 'spawnMonsters|spawn_monsters', 'Monsters appear on their own.'],
    ['Mobs', 'mobGriefing|mob_griefing', 'Mobs can change blocks: creeper craters, endermen, trampled crops.'],
    ['Mobs', 'doInsomnia|spawn_phantoms', 'Phantoms attack players who have not slept.'],
    ['Mobs', 'doPatrolSpawning|spawn_patrols', 'Pillager patrols wander the world.'],
    ['Mobs', 'doTraderSpawning|spawn_wandering_traders', 'Wandering traders visit players.'],
    ['Mobs', 'doWardenSpawning|spawn_wardens', 'Wardens appear in the deep dark.'],
    ['Mobs', 'disableRaids', 'Villages are never raided.'],
    ['Mobs', 'raids', 'Villages can be raided.'],
    ['Mobs', 'forgiveDeadPlayers|forgive_dead_players', 'Angry neutral mobs calm down when their target dies.'],
    [
        'Mobs',
        'universalAnger|universal_anger',
        'Angry neutral mobs attack every player, not only the one who hit them.',
    ],
    [
        'Mobs',
        'maxEntityCramming|max_entity_cramming',
        'How many mobs fit in one space before they take damage. 0 turns it off.',
    ],
    ['World', 'doDaylightCycle|advance_time', 'Time passes. Turn it off to freeze the sun.'],
    ['World', 'doWeatherCycle|advance_weather', 'Weather changes on its own.'],
    ['World', 'doFireTick', 'Fire spreads and burns out.'],
    [
        'World',
        'fire_spread_radius_around_player',
        'How close a player must be for fire to spread, in blocks. 0 stops it, -1 has no limit.',
    ],
    ['World', 'allowFireTicksAwayFromPlayer', 'Fire spreads even when no player is near.'],
    [
        'World',
        'randomTickSpeed|random_tick_speed',
        'How fast crops, saplings and leaves change. 3 is normal; high values cause lag.',
    ],
    ['World', 'tntExplodes|tnt_explodes', 'TNT can be lit and explodes.'],
    ['World', 'doVinesSpread|spread_vines', 'Vines grow onto neighbouring blocks.'],
    ['World', 'snowAccumulationHeight|max_snow_accumulation_height', 'How many layers of snow can pile up.'],
    ['World', 'waterSourceConversion|water_source_conversion', 'Flowing water between two sources becomes a source.'],
    ['World', 'lavaSourceConversion|lava_source_conversion', 'Flowing lava between two sources becomes a source.'],
    ['World', 'spawnChunkRadius', 'Chunks around the world spawn that always stay loaded.'],
    ['Drops', 'doMobLoot|mob_drops', 'Mobs drop items and experience.'],
    ['Drops', 'doTileDrops|block_drops', 'Broken blocks drop items.'],
    ['Drops', 'doEntityDrops|entity_drops', 'Minecarts, item frames and boats drop items.'],
    [
        'Drops',
        'projectilesCanBreakBlocks|projectiles_can_break_blocks',
        'Arrows and other projectiles can break fragile blocks.',
    ],
    [
        'Drops',
        'blockExplosionDropDecay|block_explosion_drop_decay',
        'Some blocks are lost in explosions caused by blocks.',
    ],
    ['Drops', 'mobExplosionDropDecay|mob_explosion_drop_decay', 'Some blocks are lost in explosions caused by mobs.'],
    ['Drops', 'tntExplosionDropDecay|tnt_explosion_drop_decay', 'Some blocks are lost in TNT explosions.'],
    [
        'Chat and commands',
        'announceAdvancements|show_advancement_messages',
        'Tell everyone when a player earns an advancement.',
    ],
    ['Chat and commands', 'showDeathMessages|show_death_messages', 'Tell everyone when a player dies.'],
    ['Chat and commands', 'commandBlockOutput|command_block_output', 'Operators see what command blocks do.'],
    ['Chat and commands', 'commandBlocksEnabled|command_blocks_work', 'Command blocks run their commands.'],
    [
        'Chat and commands',
        'sendCommandFeedback|send_command_feedback',
        'Players see the result of the commands they run.',
    ],
    ['Chat and commands', 'logAdminCommands|log_admin_commands', 'Write operator commands to the server log.'],
    ['Chat and commands', 'reducedDebugInfo|reduced_debug_info', 'Hide coordinates on the debug screen.'],
    ['Chat and commands', 'globalSoundEvents|global_sound_events', 'Boss sounds are heard by everyone.'],
    ['Chat and commands', 'maxCommandChainLength|max_command_sequence_length', 'How many commands one chain may run.'],
    ['Chat and commands', 'maxCommandForkCount|max_command_forks', 'How many targets one command may split into.'],
    [
        'Chat and commands',
        'commandModificationBlockLimit|max_block_modifications',
        'How many blocks one command may change.',
    ],
];
const known = new Map();
table.forEach(([group, names, help]) => names.split('|').forEach((name) => known.set(name, { group, help })));
/** Group and description of a rule; unknown rules (from mods or newer versions) go to "Other". */
export const ruleInfo = (name) => known.get(name) || { group: 'Other', help: '' };
/** "doDaylightCycle" and "advance_time" as words: "Daylight cycle", "Advance time". */
export const ruleLabel = (name) => {
    const words = name
        .replace(/^.*:/, '')
        .replace(/^do(?=[A-Z])/, '')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/_/g, ' ')
        .toLowerCase()
        .replace(/\btnt\b/g, 'TNT')
        .replace(/\bpvp\b/g, 'PvP');
    return words.charAt(0).toUpperCase() + words.slice(1);
};
