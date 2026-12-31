/* Every add-on of the panel's theme, from A to Z: where it is for a server on this computer, and where for one at Radhey Host. */

/* id, name, sign, text, and `tab` when it has a tab of its own already. `fits(one)` leaves out what a server cannot have */
export const LOCAL = [
    { id: 'activity', name: 'Activity', sign: 'activity', text: 'What was changed, who joined, when it started and stopped.' },
    { tab: 'backups', name: 'Backups', sign: 'archive', text: 'Make one, go back to one, and keep the last ones.' },
    { tab: 'console', name: 'Console', sign: 'terminal-2', text: 'What the server writes, and your commands.' },
    { id: 'crash', name: 'Crash Doctor', sign: 'stethoscope', text: 'Reads logs and crash reports and says what to do.' },
    { id: 'packs', name: 'Data Packs', sign: 'package', text: 'Recipes, loot and new worlds from Modrinth.', fits: x => !x.proxy },
    { id: 'dns', name: 'DNS Records', sign: 'world', text: 'A name of your own instead of numbers, and a check of it.' },
    { tab: 'files', name: 'File Manager', sign: 'folder', text: 'Edit, pack, unpack, copy, and older versions of a file.' },
    { id: 'rules', name: 'Game Rules', sign: 'adjustments', text: 'Keep inventory, mob damage, day and night, and the rest.', fits: x => !x.proxy },
    { page: ['import'], name: 'Importer', sign: 'file-import', text: 'Copy a server from another host over SFTP.' },
    { id: 'lag', name: 'Lag Analyzer', sign: 'gauge', text: 'Finds slow settings and measures the ticks.', fits: x => !x.proxy },
    { page: ['create', { fresh: true, from: { kind: 'pack' } }], name: 'Modpacks', sign: 'stack-2', text: 'A new server from a modpack, with everything on it.' },
    { tab: 'addons', name: 'Mods', sign: 'puzzle', text: 'Add them from Modrinth, switch them on and off.', fits: x => x.addons === 'mods' },
    { tab: 'network', name: 'Network', sign: 'network', text: 'Addresses for you, for home and for the internet.' },
    { tab: 'players', name: 'Player Manager', sign: 'users', text: 'Operators, bans, the list, and what each one carries.', fits: x => !x.proxy },
    { tab: 'addons', name: 'Plugins', sign: 'puzzle', text: 'From Modrinth, Hangar and SpigotMC.', fits: x => x.addons === 'plugins' },
    { tab: 'schedule', name: 'Schedules', sign: 'clock', text: 'Backups, restarts and commands at a time you choose.' },
    { id: 'config', name: 'Server Config', sign: 'tool', text: 'Every setting explained, the text in the list and the icon.', fits: x => !x.proxy },
    { id: 'start', name: 'Startup', sign: 'player-play', text: 'The line it starts with, and Java options.' },
    { id: 'software', name: 'Versions', sign: 'refresh', text: 'Another version, or from Vanilla to Paper or Purpur.', fits: x => x.kind !== 'custom' },
    { tab: 'worlds', name: 'World Installer', sign: 'download', text: 'From your game, a zip file, a folder or a link.', fits: x => !x.proxy },
    { tab: 'worlds', name: 'World Manager', sign: 'world', text: 'New worlds, copies, resets, and which one is used.', fits: x => !x.proxy },
    { id: 'map', name: 'World Map', sign: 'map', text: 'Your world from above, with players and markers.', fits: x => !x.proxy },
]
/* These need a machine that serves many people. For one computer there is nothing honest to show, so the page says where they are */
export const HOSTED = [
    ['Databases', 'stack-2', 'MySQL runs on the servers of Radhey Host.'], ['Server Expiry', 'calendar-event', 'A server on this PC never runs out.'],
    ['Subdomains', 'world', 'A free name under radheyhost.in for a server there.'], ['Users', 'users', 'Give friends a sign-in to the panel, with only what they may do.'],
]
export const fitting = one => LOCAL.filter(x => !x.fits || x.fits(one))

/* The pages of the panel, behind /server/<id>. `key` is the add-on that has to be switched on for this server, `mine` says it is only for Minecraft */
export const CLOUD = [
    ['Server', [['Console', 'terminal-2', ''], ['Summary', 'info-circle', '/overview'], ['File Manager', 'folder', '/files'], ['Databases', 'stack-2', '/databases'], ['Schedules', 'clock', '/schedules'], ['Users', 'users', '/users'], ['Backups', 'archive', '/backups'], ['Network and DNS', 'network', '/network'], ['Startup', 'player-play', '/startup'], ['Settings', 'adjustments', '/settings'], ['Activity', 'activity', '/activity']]],
    ['Minecraft add-ons', [['Crash Doctor', 'stethoscope', '/crash'], ['Importer', 'file-import', '/import'], ['Lag Analyzer', 'gauge', '/lag'], ['Mods', 'puzzle', '/mods', 'mods'], ['Modpacks', 'package', '/modpacks', 'modpacks'], ['Overview', 'cloud', '/minecraft'], ['Player Manager', 'users', '/players'], ['Plugins', 'puzzle', '/plugins', 'plugins'], ['Server Config', 'tool', '/properties', 'properties'], ['Subdomains', 'world', '/subdomains', 'subdomains'], ['Versions', 'refresh', '/versions', 'versions'], ['World Installer', 'download', '/world-installer', 'worlds'], ['World Manager', 'world', '/worlds'], ['World Map', 'map', '/map']]],
    ['Your account', [['Account', 'users', '@/account'], ['API keys', 'lock', '@/account/api'], ['SSH keys', 'terminal-2', '@/account/ssh'], ['Social login', 'login', '@/account/connections'], ['Account activity', 'activity', '@/account/activity']]],
]
export const cloudPages = one => CLOUD.map(([title, all]) => [title, title === 'Minecraft add-ons' && !one.minecraft && !one.game ? [] : all.filter(([, , , key]) => !key || one.addons?.includes(key)).map(([name, sign, way]) => ({ name, sign, way: way[0] === '@' ? way.slice(1) : `/server/${one.id}${way}` }))]).filter(([, all]) => all.length)
/* Which of them the owner of the panel has not switched on here */
export const missingKeys = one => CLOUD[1][1].filter(([, , , key]) => key && !one.addons?.includes(key)).map(([name]) => name)
