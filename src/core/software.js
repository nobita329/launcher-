/* The programs a server can run, each from the place its own makers offer it, with their checksum. Spigot is not here: its
   makers allow no ready files, everybody has to build it with their BuildTools. Its plugins run on Paper. */
import { LauncherError } from './errors.js'
import { ask, pause } from './net.js'
import { compare, place } from './versions.js'

export const PLACES = {
    papermc: 'https://fill.papermc.io/v3/projects', purpur: 'https://api.purpurmc.org/v2/purpur', fabricGames: 'https://meta.fabricmc.net/v2/versions/game', quilt: 'https://meta.quiltmc.org/v3/versions',
    neoforge: 'https://maven.neoforged.net/releases/net/neoforged/neoforge', neoforgeList: 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge',
    forge: 'https://maven.minecraftforge.net/net/minecraftforge/forge', forgeList: 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json',
}
/* `loaders` are the names Modrinth has for what fits. `join` is what a player needs on his side */
export const KINDS = {
    paper: { name: 'Paper', text: 'Fast, and takes plugins. The usual choice.', addons: 'plugins', loaders: ['paper', 'spigot', 'bukkit'] },
    vanilla: { name: 'Vanilla', text: 'The server of Mojang as it is, snapshots too.', addons: null, loaders: [] },
    fabric: { name: 'Fabric', text: 'For mods. The launcher gives them to your game too.', addons: 'mods', loaders: ['fabric'], join: 'fabric' },
    purpur: { name: 'Purpur', text: 'Paper with many more switches. Takes plugins.', addons: 'plugins', loaders: ['purpur', 'paper', 'spigot', 'bukkit'] },
    folia: { name: 'Folia', text: 'Paper for very many players at once. Only plugins made for it.', addons: 'plugins', loaders: ['folia'] },
    quilt: { name: 'Quilt', text: 'For mods of Quilt and most of Fabric.', addons: 'mods', loaders: ['quilt', 'fabric'], join: 'other' },
    neoforge: { name: 'NeoForge', text: 'For large mods. This launcher cannot start the game with them yet.', addons: 'mods', loaders: ['neoforge'], join: 'other' },
    forge: { name: 'Forge', text: 'For older large mods. This launcher cannot start the game with them yet.', addons: 'mods', loaders: ['forge'], join: 'other' },
    velocity: { name: 'Velocity', text: 'Connects several servers into one network. No world of its own.', addons: 'plugins', loaders: ['velocity'], proxy: true },
    custom: { name: 'Your own file', text: 'A server program you have as a .jar file.', addons: null, loaders: [] },
}
export const kindOf = value => { if (!Object.hasOwn(KINDS, value ?? '')) throw new LauncherError('BAD_INPUT', 'server software'); return value }
const WORD = /^[\w.+-]{1,64}$/
const word = value => { if (!WORD.test(value ?? '')) throw new LauncherError('SERVER_DOWN', `An unusable version: ${String(value).slice(0, 80)}`); return value }
const newest = (a, b) => compare(b, a)
/* "21.11.3" is for Minecraft 1.21.11, "26.4.1.7" for 26.4.1 */
export const gameOf = version => {
    const n = /^(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?(-[\w.+-]+)?$/.exec(version)
    if (!n || n[1] === '0') return null
    return n[4] !== undefined ? `${n[1]}.${n[2]}${n[3] === '0' ? '' : `.${n[3]}`}` : Number(n[1]) < 26 ? `1.${n[1]}${n[2] === '0' ? '' : `.${n[2]}`}` : null
}

export class Software {
    constructor(versions, addresses = {}) { this.versions = versions; this.at = { ...PLACES, ...addresses }; this.lists = new Map() }
    async kept(name, get) {
        const old = this.lists.get(name)
        if (old && Date.now() - old.time < 6e5) return old.list
        const list = await get()
        this.lists.set(name, { list, time: Date.now() })
        return list
    }
    async neo(signal) {
        return this.kept('neo', async () => {
            const all = new Map()
            for (const x of (await ask(this.at.neoforgeList, { signal })).versions ?? []) { const game = gameOf(x), old = all.get(game); if (game && (!old || !x.includes('-') || old.includes('-'))) all.set(game, x) }
            return all
        })
    }
    async forge(signal) {
        return this.kept('forge', async () => {
            const all = new Map()
            // before 1.17 it was built differently
            for (const [key, build] of Object.entries((await ask(this.at.forgeList, { signal })).promos ?? {})) { const [, game, sort] = /^([\d.]+)-(latest|recommended)$/.exec(key) ?? []; if (game && compare(game, '1.17') > 0 && (sort === 'recommended' || !all.has(game))) all.set(game, build) }
            return all
        })
    }
    /* What there is for a kind, the newest first: [{ id, stable }] */
    async list(kind, signal) {
        kindOf(kind)
        const plain = list => list.map(id => ({ id, stable: !/[a-z]/i.test(id) }))
        if (kind === 'vanilla' || kind === 'custom') {
            const all = (await this.versions.list(signal)).versions, last = all.findIndex(x => x.id === '1.2.5')
            return all.slice(0, last < 0 ? undefined : last + 1).map(x => ({ id: x.id, stable: x.type === 'release' }))
        }
        return this.kept(`list ${kind}`, async () => {
            if (['paper', 'folia', 'velocity'].includes(kind)) return plain(Object.values((await ask(`${this.at.papermc}/${kind}`, { signal })).versions).flat())
            if (kind === 'purpur') return plain([...(await ask(this.at.purpur, { signal })).versions].reverse())
            if (kind === 'fabric' || kind === 'quilt') return (await ask(kind === 'fabric' ? this.at.fabricGames : `${this.at.quilt}/game`, { signal })).map(x => ({ id: x.version, stable: x.stable }))
            return plain([...(kind === 'forge' ? await this.forge(signal) : await this.neo(signal)).keys()].sort(newest))
        })
    }
    /* What has to be downloaded for one version and how the server is started then. Ways are inside the folder of the server */
    async plan(kind, id, signal) {
        kindOf(kind); word(id)
        const none = error => { throw ['NOT_FOUND'].includes(error.code) || [400, 404].includes(error.status) ? new LauncherError('HOST_NONE', { name: KINDS[kind].name, version: id }) : error }
        // A proxy has its own numbers. Any Java that runs the newest game is new enough for it
        const game = await this.versions.version(KINDS[kind].proxy ? (await this.versions.list(signal)).latest.release : id, signal)
        const done = (build, files, start, more) => ({ kind, version: id, build: String(build), game, files, start, ...more })
        const jar = { jar: 'server.jar' }
        if (kind === 'custom') return done('', [], jar)
        if (kind === 'vanilla') {
            const file = game.downloads?.server
            if (!file) none({ code: 'NOT_FOUND' })
            return done('', [{ url: file.url, sha1: file.sha1, size: file.size, way: 'server.jar' }], jar)
        }
        if (['paper', 'folia', 'velocity'].includes(kind)) {
            const one = await ask(`${this.at.papermc}/${kind}/versions/${encodeURIComponent(id)}/builds/latest`, { signal }).catch(none), file = one.downloads?.['server:default']
            if (!file || !/^[0-9a-f]{64}$/.test(file.checksums?.sha256 ?? '')) none({ code: 'NOT_FOUND' })
            return done(one.id, [{ url: file.url, sha256: file.checksums.sha256, size: file.size, way: 'server.jar' }], jar, { early: one.channel && !['STABLE', 'RECOMMENDED'].includes(one.channel) })
        }
        if (kind === 'purpur') {
            const one = await ask(`${this.at.purpur}/${encodeURIComponent(id)}/latest`, { signal }).catch(none)
            if (one.result !== 'SUCCESS' || !/^[0-9a-f]{32}$/.test(one.md5 ?? '')) none({ code: 'NOT_FOUND' })
            return done(one.build, [{ url: `${this.at.purpur}/${encodeURIComponent(id)}/${word(one.build)}/download`, md5: one.md5, way: 'server.jar' }], jar)
        }
        if (kind === 'fabric' || kind === 'quilt') {
            // The loader is started with its own parts, and finds the server of Mojang next to it
            const home = kind === 'fabric' ? this.versions.addresses.fabric : `${this.at.quilt}/loader`
            const builds = await ask(`${home}/${encodeURIComponent(id)}`, { signal }).catch(none)
            const build = (builds.find(x => x.loader.stable ?? !x.loader.version.includes('-')) ?? builds[0])?.loader.version
            if (!build || !game.downloads?.server) none({ code: 'NOT_FOUND' })
            const sheet = await ask(`${home}/${encodeURIComponent(id)}/${encodeURIComponent(word(build))}/server/json`, { signal }).catch(none)
            const parts = await Promise.all(sheet.libraries.map(async x => { const way = place(x.name), url = new URL(way, x.url).href; return { url, sha1: x.sha1 ?? await this.versions.sum(url, signal), size: x.size, way: `libraries/${way}` } }))
            const { url, sha1, size } = game.downloads.server
            return done(build, [{ url, sha1, size, way: 'server.jar' }, ...parts], { main: sheet.mainClass, classpath: parts.map(x => x.way), jvm: [...sheet.arguments?.jvm ?? [], '-Dfabric.gameJarPath=server.jar', '-Dloader.gameJarPath=server.jar'] })
        }
        const build = (kind === 'forge' ? await this.forge(signal) : await this.neo(signal)).get(id)
        if (!build) none({ code: 'NOT_FOUND' })
        const name = kind === 'forge' ? `${id}-${word(build)}` : word(build), url = `${this.at[kind]}/${name}/${kind}-${name}-installer.jar`
        // Their storage sometimes says "not found" the first time somebody asks for a file, and has it a moment later
        const sha1 = await this.versions.sum(url, signal).catch(async error => { if (error.code !== 'NOT_FOUND') throw error; await pause(1500, signal); return this.versions.sum(url, signal).catch(none) })
        return done(build, [{ url, sha1, way: 'installer.jar' }], { list: `libraries/net/${kind === 'forge' ? 'minecraftforge' : 'neoforged'}/${kind}/${name}/${this.versions.system.os === 'windows' ? 'win' : 'unix'}_args.txt` }, { installer: 'installer.jar' })
    }
}
