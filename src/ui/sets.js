/* Ready-made sets: several mods with one click. Every one comes from the page of its author on Modrinth, with what it needs.
   `mods` are the names there; what has no file for a version yet is left out and said so. */
export const GAME_SETS = [
    { id: 'speed', sign: 'bolt', title: 'More FPS', text: 'Faster drawing, less memory, and quiet in the background.', mods: ['sodium', 'lithium', 'ferrite-core', 'immediatelyfast', 'entityculling', 'moreculling', 'dynamic-fps'] },
    { id: 'hud', sign: 'activity', title: 'Numbers on the screen', text: 'FPS, coordinates, armour and hunger at a glance.', mods: ['fpsdisplay', 'coordinates-display', 'armor-hud', 'appleskin', 'modmenu'] },
    { id: 'keys', sign: 'device-gamepad-2', title: 'Keystrokes and sprint', text: 'Shows your keys and clicks, and whether you sprint.', mods: ['modern-keystrokes', 'toggle-sprint-display', 'modmenu'] },
    { id: 'zoom', sign: 'search', title: 'Zoom and free look', text: 'Zoom with one key, and look around without turning.', mods: ['zoomify', 'freelook'] },
    { id: 'map', sign: 'world', title: 'Minimap and world map', text: 'With waypoints, for you alone or on a server.', mods: ['xaeros-minimap', 'xaeros-world-map'] },
    { id: 'voice', sign: 'headset', title: 'Voice chat', text: 'Talk to players near you. The server needs it too.', mods: ['simple-voice-chat'] },
    { id: 'shine', sign: 'sun', title: 'Shaders and light', text: 'Shader packs, and torches that light up in the hand.', mods: ['iris', 'sodium', 'lambdynamiclights'] },
    { id: 'life', sign: 'users', title: 'Livelier players', text: 'Skins with depth, better animations, heads in the chat.', mods: ['3dskinlayers', 'not-enough-animations', 'chat-heads'] },
    { id: 'discord', sign: 'send', title: 'Status in Discord', text: 'Your friends see what you play.', mods: ['simple-discord-rpc'] },
]
const PLUGINS = [
    { id: 'voice', sign: 'headset', title: 'Voice chat', text: 'Players near each other can talk. Their game needs it too. It uses UDP port 24454.', mods: ['simple-voice-chat'] },
    { id: 'basics', sign: 'tool', title: 'The basics', text: 'Homes, warps, kits, and rights for every rank.', mods: ['essentialsx', 'luckperms'] },
    { id: 'build', sign: 'pencil', title: 'Building', text: 'Change large areas with a few commands.', mods: ['worldedit'] },
    { id: 'versions', sign: 'stack-2', title: 'Newer versions may join', text: 'Players with a newer Minecraft can join too.', mods: ['viaversion'] },
    { id: 'bedrock', sign: 'device-desktop', title: 'Players on phone and console', text: 'Lets Bedrock Edition join, over UDP port 19132.', mods: ['geyser'] },
]
const SERVER_MODS = [
    { id: 'speed', sign: 'bolt', title: 'Faster server', text: 'Less work for the processor and less memory.', mods: ['lithium', 'ferrite-core'] },
    { id: 'voice', sign: 'headset', title: 'Voice chat', text: 'Players near each other can talk. It uses UDP port 24454.', mods: ['simple-voice-chat'] },
    { id: 'rights', sign: 'lock', title: 'Rights', text: 'Who may do what, for every rank.', mods: ['luckperms'] },
]
export const serverSets = one => one.proxy ? PLUGINS.filter(x => ['versions', 'bedrock'].includes(x.id)) : one.addons === 'plugins' ? PLUGINS : SERVER_MODS
