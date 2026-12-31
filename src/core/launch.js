/* Puts the command line together and starts the game. */
import { spawn } from 'node:child_process'
import { copyFile, mkdir, open, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { inside } from './files.js'
import { allowed } from './versions.js'
import { unzip } from './zip.js'

/* What the official launcher uses for versions that bring no settings of their own */
const USUAL = ['-XX:+UnlockExperimentalVMOptions', '-XX:+UseG1GC', '-XX:G1NewSizePercent=20', '-XX:G1ReservePercent=20', '-XX:MaxGCPauseMillis=50', '-XX:G1HeapRegionSize=32M']

const flat = (list, sys, features) => (list ?? []).flatMap(x => typeof x === 'string' ? [x] : allowed(x.rules, sys, features) ? [x.value].flat() : [])

/* Can this version go straight to a world ("singleplayer") or a server ("multiplayer")? Minecraft can since 1.20 */
export const goesStraight = (version, where) => JSON.stringify(version.arguments?.game ?? []).includes(`is_quick_play_${where}`)

export const commandLine = ({ version, name, sys, account, memory, classpath, log, natives, gameDir, assetsDir, libraries, assets, launcher, server, world, own = [], features = {} }) => {
    // New versions join a server by themselves when they are asked to, older ones know two plain words for it. For a world there are no such words
    const quick = !!server && goesStraight(version, 'multiplayer')
    if (quick) features = { ...features, is_quick_play_multiplayer: true }
    else if (world && goesStraight(version, 'singleplayer')) features = { ...features, is_quick_play_singleplayer: true }
    const values = {
        quickPlayMultiplayer: server?.address ?? '', quickPlaySingleplayer: world ?? '',
        auth_player_name: account.name, auth_uuid: account.id, auth_access_token: account.token, auth_session: `token:${account.token}:${account.id}`, auth_xuid: account.xuid ?? '', clientid: account.clientId ?? '',
        user_type: 'msa', user_properties: '{}', version_name: name, version_type: version.type, game_directory: gameDir, assets_root: assetsDir, game_assets: assets.legacyDir ?? assetsDir, assets_index_name: assets.id,
        natives_directory: natives, launcher_name: launcher.name, launcher_version: launcher.version, classpath: classpath.join(delimiter), classpath_separator: delimiter, library_directory: libraries,
    }
    const fill = text => text.replace(/\$\{(\w+)\}/g, (all, key) => values[key] ?? all)
    const jvm = version.arguments ? flat(version.arguments.jvm, sys, features) : [...version.moreJvm ?? [], '-Djava.library.path=${natives_directory}', '-cp', '${classpath}']
    // Java takes one way to clean its memory and refuses to start with two, so the one of the player replaces the usual one
    const cleans = x => /^-XX:\+Use\w+GC$/.test(x), usual = (version.arguments?.['default-user-jvm'] ? flat(version.arguments['default-user-jvm'], sys, features) : USUAL).filter(x => !cleans(x) || !own.some(cleans))
    const game = version.arguments ? flat(version.arguments.game, sys, features) : version.minecraftArguments.split(' ')
    return [...usual, `-Xmx${memory}M`, ...own, ...jvm, ...log ? [log.argument.replace('${path}', log.path)] : [], version.mainClass, ...game, ...server && !quick ? ['--server', server.host, '--port', String(server.port)] : []].map(fill)
}

/* Native code: old versions want it unpacked, new ones unpack it themselves into folders that have to exist */
export const unpack = async (folder, natives, version, sys) => {
    await rm(folder, { recursive: true, force: true })
    await mkdir(folder, { recursive: true })
    for (const { path, exclude } of natives) await unzip(path, name => !exclude.some(x => name.startsWith(x)) && !name.startsWith('META-INF/'), async (name, data) => {
        const at = inside(folder, name)
        await mkdir(dirname(at), { recursive: true })
        await writeFile(at, data)
    })
    for (const one of flat(version.arguments?.jvm, sys)) { const sub = /\$\{natives_directory\}\/(\w+)$/.exec(one); if (sub) await mkdir(join(folder, sub[1]), { recursive: true }) }
}
/* Versions before 1.7.10 want their sounds with real names instead of checksums */
export const oldAssets = async (assets, root, gameDir) => {
    if (!assets.legacy) return undefined
    const folder = assets.resources ? join(gameDir, 'resources') : inside(root, 'assets', 'virtual', assets.id)
    for (const { name, path, size } of assets.list) {
        const at = inside(folder, name)
        if ((await stat(at).catch(() => null))?.size === size) continue
        await mkdir(dirname(at), { recursive: true })
        await copyFile(path, at)
    }
    return folder
}

const TOO_LITTLE = /could not reserve enough space|insufficient memory|cannot allocate memory|invalid maximum heap size|java heap too large|os::commit_memory/i
/* The game writes into a file and is no child that dies with the launcher. `ended` gets what happened. */
export const run = async (program, args, { cwd, log, secret, ended }) => {
    await mkdir(cwd, { recursive: true })
    const file = await open(log, 'w')
    const env = { ...process.env }
    for (const key of ['ELECTRON_RUN_AS_NODE', '_JAVA_OPTIONS', 'JAVA_TOOL_OPTIONS']) delete env[key]
    const child = spawn(program, args, { cwd, env, detached: true, stdio: ['ignore', file.fd, file.fd] })
    // Heard from the first moment on: a game that fails at once must not be missed
    const over = new Promise(yes => child.once('exit', (code, signal) => yes({ code, signal })))
    try { await new Promise((yes, no) => { child.once('spawn', yes); child.once('error', no) }) }
    catch (error) { await file.close(); throw error }
    await file.close()
    child.unref()
    over.then(async ({ code, signal }) => {
        let text = ''
        // Very old versions print the key of the session. It must not stay in a file that people send around
        try { text = await readFile(log, 'utf8'); if (secret && text.includes(secret)) { text = text.replaceAll(secret, '[removed]'); await writeFile(log, text) } } catch { /* the log is a help, not a must */ }
        ended({ code, signal, little: signal === 'SIGKILL' || TOO_LITTLE.test(text.slice(0, 20000)) || TOO_LITTLE.test(text.slice(-20000)) })
    })
    return child
}
