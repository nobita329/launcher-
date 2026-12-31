/* Every problem the player can meet, with the words for it: what happened and what to do. `detail` is for whoever helps. */
const gb = n => `${(n / 1e9).toFixed(1)} GB`
const TEXTS = {
    OFFLINE: ['No internet connection', 'The launcher cannot reach the servers it needs. Check your connection and try again.'],
    SERVER_DOWN: ['A server does not answer properly', 'This is not your fault and usually passes. Try again in a few minutes.'],
    CHECKSUM: ['A downloaded file is damaged', 'It arrived differently from what it should be, three times in a row, and was thrown away. Try again, or use another network.'],
    DISK_FULL: ['Not enough space on the disk', x => x?.need ? `The download needs ${gb(x.need)} and there are ${gb(x.free)} free. Make space, or choose a folder on another disk in Settings.` : 'Make space, or choose a folder on another disk in Settings.'],
    NO_ACCESS: ['The launcher may not write here', 'Another program holds a file, or the folder is protected. Close the game and other launchers, or choose another folder in Settings.'],
    JAVA_MISSING: ['Java was not found', 'The Java from Settings does not exist any more. Choose it again, or go back to the automatic one.'],
    JAVA_BROKEN: ['Java does not start', 'The launcher deleted its copy. Press Play again to download it anew.'],
    JAVA_OWN_BROKEN: ['This is not a working Java', 'Choose the file java.exe or javaw.exe in the bin folder of a Java installation, or go back to the automatic one.'],
    JAVA_OLD: ['This Java is too old', x => `Minecraft ${x.version} needs Java ${x.need} or newer, the one from Settings is Java ${x.has}. Go back to the automatic one.`],
    JAVA_NONE: ['There is no Java for this computer', 'Mojang offers none for this kind of system and this version. Choose your own Java in Settings.'],
    GAME_CRASHED: ['The game stopped with an error', 'Open the last log of the instance to see why. If mods are installed, switch the newest one off and try again.'],
    GAME_KILLED: ['The game could not start', 'The computer ended it right away, often because of too little memory. Lower the memory in Settings and close other programs.'],
    VERSION_GONE: ['This version is not in the list of Mojang', 'Choose another version in the settings of the instance.'],
    BUSY: ['Something else is still running', 'Wait until the download is done, or cancel it.'],
    RUNNING: ['The game is running', 'Close the game first.'],
    WORLD_OPEN: ['The game has this world open', 'Save and quit to the title screen, then try again. A copy made while you play would be damaged.'],
    NOT_SIGNED_IN: ['You are not signed in', 'Sign in with your Microsoft account first.'],
    NO_CLIENT_ID: ['The sign-in with Microsoft is not ready yet', 'Radhey Host still has to register the launcher at Microsoft. Hosting, the panel and billing work without it.'],
    CLIENT_ID_UNKNOWN: ['Microsoft does not know this launcher', 'For Radhey Host: check the application ID in config/app.json, and that the app allows personal Microsoft accounts.'],
    GOOGLE_NOT_READY: ['Google cannot be used here yet', x => `${x.host} does not offer it to the launcher. Use another way to sign in.`],
    GOOGLE_REFUSED: ['The sign-in with Google was not completed', 'You or Google stopped it. Try again when you are ready.'],
    CLIENT_ID_SETUP: ['The app at Microsoft is not set up completely', 'It needs personal Microsoft accounts, the address http://localhost under "Mobile and desktop applications", and "Allow public client flows" switched on.'],
    NOT_APPROVED: ['Mojang has not approved this launcher yet', 'Your account is fine. The publisher of the launcher has to ask Mojang for access first, and Mojang checks every request by hand.'],
    SIGN_IN_REFUSED: ['The sign-in was not completed', 'You or Microsoft stopped it. Try again when you are ready.'],
    SIGN_IN_LATE: ['The sign-in took too long', 'The code or the page is no longer valid. Start again.'],
    SIGN_IN_AGAIN: ['Please sign in again', 'Microsoft ended your last sign-in. This happens after a new password or a long pause.'],
    SIGN_IN_FAILED: ['The sign-in did not work', 'Try again. If it keeps happening, pass on the line below.'],
    XBOX_NONE: ['This account has no Xbox profile yet', 'Sign in once at xbox.com with the same account, make a profile, and come back.'],
    XBOX_BANNED: ['This account is banned from Xbox', 'Without Xbox the game does not let anybody sign in. Xbox support can say more.'],
    XBOX_COUNTRY: ['Xbox is not available in the country of this account', 'Minecraft uses Xbox for the sign-in, so it does not work there.'],
    XBOX_ADULT: ['This account needs an age check', 'Do it on the pages of Xbox, then sign in again.'],
    XBOX_CHILD: ['This is an account of a child', 'An adult has to add it to a Microsoft family and allow it. Then sign in again.'],
    NOT_OWNED: ['This account does not own Minecraft: Java Edition', 'Sign in with the account that bought the game, or buy it on minecraft.net.'],
    NO_PROFILE: ['This account has no player name yet', 'Choose one on minecraft.net, then sign in again.'],
    JAVA_OPTIONS: ['These Java options are not accepted', 'They begin with -X, -XX: or -D, with a space between them. Options that load other programs are refused.'],
    KEYS_UNSAFE: ['Your sign-in cannot be kept', 'This system has no safe place for it. You can play now, and sign in again next time.'],
    MOD_NONE: ['This mod has no file for this version', x => `The author offers nothing for Minecraft ${x.version}${x.type === 'plugin' ? '' : ` with ${{ neoforge: 'NeoForge', forge: 'Forge', quilt: 'Quilt' }[x.loader] ?? 'Fabric'}`}.`],
    BAD_ADDRESS: ['This is not the address of a server', 'It looks like play.example.com or play.example.com:25565.'],
    PANEL_SIGN_IN: ['You are not signed in to the panel', 'Open the panel here in the launcher and sign in. Your servers appear by themselves then.'],
    PANEL_REFUSED: ['The panel did not do that', 'The server may be suspended or just being installed, or your account may not control it.'],
    PACK_NONE: ['This modpack is not made for Fabric', 'The launcher starts modpacks for Fabric only. Choose another one.'],
    PACK_BROKEN: ['This modpack cannot be used', 'Its file is not what it should be, so nothing of it was kept. Choose another one, or tell its author.'],
    HOST_NONE: ['There is no server for this version', x => `${x.name} has nothing for ${x.version} yet. Choose another version, or other server software.`],
    HOST_EULA: ['The Minecraft EULA is not accepted', 'Mojang lets nobody run a server without it. Read it and agree, then the server starts.'],
    HOST_PORT: ['Another program uses this port', x => `Port ${x.port} is taken, often by a second server. Give this one another port in its settings.`],
    HOST_MEMORY: ['Not enough free memory', x => `The server wants ${(x.need / 1024).toFixed(1)} GB and only ${(x.free / 1024).toFixed(1)} GB are free. Close other programs, or give the server less.`],
    HOST_ON: ['The server is running', 'Stop it first. Its files must not change while it uses them.'],
    HOST_OFF: ['The server is not running', 'Start it first.'],
    HOST_BROKEN: ['This server is not complete', 'Its installation was interrupted. Install it again in its settings; worlds stay as they are.'],
    HOST_CRASHED: ['The server stopped with an error', x => x?.why ?? 'The console shows what happened last. If plugins or mods were added, switch the newest one off and try again.'],
    HOST_LOOP: ['The server keeps crashing', 'It crashed three times within ten minutes, so it is not started again by itself. The console shows why.'],
    HOST_INSTALL: ['The installer of the server software failed', 'Try again. If it keeps happening, choose another version.'],
    HOST_LATE: ['The server does not answer yet', 'It is still loading. The console shows how far it is. Try to join again in a moment.'],
    WORLD_NONE: ['There is no world in it', 'Choose the folder or the zip file of one Minecraft: Java Edition world. It has a file called level.dat.'],
    WORLD_NAME: ['This name does not work', 'The name of a world is the name of a folder. Use letters, numbers and spaces.'],
    WORLD_TAKEN: ['There is a world with this name', 'Choose another name.'],
    BACKUP_BROKEN: ['This backup cannot be used', 'The file is damaged or no backup of this launcher. Nothing was changed.'],
    MOD_SIDE: ['This mod is only for players', 'It does nothing on a server, or stops it from starting. Add it to your own game instead.'],
    MOD_FILE: ['This is no mod or plugin', 'Choose a .jar file from the page of its author.'],
    MOD_LOST: ['This plugin was not found', 'No single file in the folder fits its name. Switch it off by hand on the page of the plugins or mods.'],
    PLUGIN_ELSEWHERE: ['This plugin has to be fetched by hand', 'Its author keeps the file on another website, or sells it. Download it there, then add it with "Add a file".'],
    PACK_FILE: ['This is no data pack', 'Choose a .zip file with pack.mcmeta in it, as it comes from the page of its author.'],
    ICON_BAD: ['This picture does not fit', 'The icon of a server is a PNG picture of 64 by 64 pixels.'],
    FILE_NAME: ['This name does not work', 'Windows does not allow it for a file. Leave out \\ / : * ? " < > | and a point at the end.'],
    FILE_TAKEN: ['There is a file with this name', 'Choose another name.'],
    LINK_BAD: ['This is no link to a file', 'It has to start with https:// and lead right to the file.'],
    DOMAIN_BAD: ['This is no domain', 'It looks like play.example.com.'],
    SPARK_NONE: ['This server has no spark', 'Paper brings it from Minecraft 1.21 on. For other servers add the plugin or mod called spark.'],
    SFTP_ADDRESS: ['This is not the address of an SFTP server', 'It looks like node.example.com:2022 or sftp://node.example.com:2022. Your old host shows it next to the user name.'],
    SFTP_LOGIN: ['The other server refused the sign-in', 'Check the user name and the password. In most panels the user name looks like name.1a2b3c4d.'],
    SFTP_OFF: ['The other server does not answer', 'Check the address and the port. SFTP often has port 2022, or 22.'],
    SFTP_KEY: ['You connect to this server for the first time', 'Compare its fingerprint if your old host shows one.'],
    SFTP_CHANGED: ['This server has another key than last time', 'Either your old host set it up anew, or somebody stands in between. Ask the host before you go on.'],
    SFTP_REFUSED: ['The other server does not let you read this', 'Your account there may not open this folder.'],
    SFTP_GONE: ['The connection to the other server ended', 'Connect again.'],
    SFTP_BROKEN: ['The other server answered something unexpected', 'Try again. If it keeps happening, pass on the line below.'],
    SKIN_BAD: ['This is no skin', 'A skin is a PNG picture of 64 by 64 pixels, or 64 by 32 for very old ones.'],
    BAD_INPUT: ['This did not work', 'The launcher got a value it does not accept.'],
    UNKNOWN: ['Something went wrong', 'Try again. If it keeps happening, pass on the line below.'],
}
export const problem = (code, detail) => {
    const [title, text] = TEXTS[code] ?? TEXTS.UNKNOWN
    return { code, title, text: typeof text === 'function' ? text(detail) : text, detail: typeof detail === 'string' ? detail.slice(0, 300) : undefined }
}
export class LauncherError extends Error {
    constructor(code, detail) { super(code); this.name = 'LauncherError'; this.code = code; this.more = detail }
}
export const cancelled = () => new LauncherError('CANCELLED')

/* Errors of Node.js in the words from above */
export const known = error => {
    if (error instanceof LauncherError) return error
    if (error?.name === 'AbortError') return cancelled()
    const code = error?.code ?? error?.cause?.code
    const text = `${error?.message ?? error}${error?.cause?.message ? `: ${error.cause.message}` : ''}`
    if (code === 'ENOSPC' || code === 'EDQUOT') return new LauncherError('DISK_FULL')
    if (['EACCES', 'EPERM', 'EBUSY', 'EROFS'].includes(code)) return new LauncherError('NO_ACCESS', text)
    if (['ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'ENETDOWN', 'EHOSTUNREACH', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE'].includes(code) || String(code).startsWith('UND_ERR') || error?.message === 'fetch failed') return new LauncherError('OFFLINE', text)
    return new LauncherError('UNKNOWN', text)
}
export const plain = error => { const one = known(error); return problem(one.code, one.more) }
