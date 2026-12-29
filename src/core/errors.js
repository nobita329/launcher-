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
    NOT_SIGNED_IN: ['You are not signed in', 'Sign in with your Microsoft account first.'],
    NO_CLIENT_ID: ['The Microsoft application ID is missing', 'It has to be entered before anybody can sign in.'],
    BAD_CLIENT_ID: ['This is not an application ID', 'It has 32 letters and digits in five groups, for example 00000000-0000-0000-0000-000000000000.'],
    CLIENT_ID_UNKNOWN: ['Microsoft does not know this application ID', 'Check that it is the application (client) ID, and that the app allows personal Microsoft accounts.'],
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
    NO_PROFILE: ['This account has no player name yet', 'Choose one on minecraft.net or in the official launcher, then sign in again.'],
    KEYS_UNSAFE: ['Your sign-in cannot be kept', 'This system has no safe place for it. You can play now, and sign in again next time.'],
    MOD_NONE: ['This mod has no file for this version', x => `The author offers nothing for Minecraft ${x.version} with Fabric.`],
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
