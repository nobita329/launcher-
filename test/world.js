/* A small copy of the outside world for the tests: Mojang, Fabric, Modrinth, Microsoft, Xbox and Minecraft on one local server.
   The "Java" it hands out writes down how it was called (java.js). */
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Launcher } from '../src/core/launcher.js'
import { java as program, sys, windows } from './java.js'

export const sha = (data, kind = 'sha1') => createHash(kind).update(data).digest('hex')
export const world = async (change = {}) => {
    const files = new Map(), asked = [], rules = []
    const server = createServer(async (q, r) => {
        let body = ''
        for await (const x of q) body += x
        const url = new URL(q.url, 'http://x')
        asked.push({ method: q.method, path: url.pathname, query: url.searchParams, body, headers: q.headers })
        for (const rule of rules) { const done = rule(url, body, r, q); if (done) return }
        const file = files.get(url.pathname)
        if (file === undefined) { r.statusCode = 404; return r.end('{}') }
        r.end(Buffer.isBuffer(file) || typeof file === 'string' ? file : JSON.stringify(file))
    })
    await new Promise(go => server.listen(0, '127.0.0.1', go))
    const base = `http://127.0.0.1:${server.address().port}`
    const put = (path, data) => { const text = Buffer.isBuffer(data) || typeof data === 'string' ? data : JSON.stringify(data); files.set(path, text); return { url: base + path, sha1: sha(text), size: Buffer.byteLength(text) } }

    const lib = put('/lib/a/b/1/b-1.jar', 'library')
    const other = put('/lib/w/w/1/w-1.jar', 'only on another system')
    const asset = 'sound', sum = sha(asset); put(`/assets/${sum.slice(0, 2)}/${sum}`, asset)
    const version = {
        id: '26.4.1', type: 'release', mainClass: 'net.minecraft.client.main.Main', javaVersion: { component: 'java-test', majorVersion: 25 }, assets: '36',
        assetIndex: { id: '36', ...put('/index.json', { objects: { 'minecraft/sounds/a.ogg': { hash: sum, size: asset.length } } }) },
        downloads: { client: put('/client.jar', 'the game'), server: put('/server.jar', 'the server') },
        libraries: [{ name: 'a:b:1', downloads: { artifact: { path: 'a/b/1/b-1.jar', ...lib } } }, { name: 'w:w:1', rules: [{ action: 'allow', os: { name: 'osx' } }], downloads: { artifact: { path: 'w/w/1/w-1.jar', ...other } } }],
        arguments: { 'default-user-jvm': [{ value: ['-XX:+UseZGC'] }], jvm: ['-Djava.library.path=${natives_directory}/java', '-cp', '${classpath}'],
            game: ['--username', '${auth_player_name}', '--uuid', '${auth_uuid}', '--accessToken', '${auth_access_token}', { rules: [{ action: 'allow', features: { is_demo_user: true } }], value: '--demo' }, { rules: [{ action: 'allow', features: { is_quick_play_singleplayer: true } }], value: ['--quickPlaySingleplayer', '${quickPlaySingleplayer}'] }] },
        logging: { client: { argument: '-Dlog4j.configurationFile=${path}', file: { id: 'log.xml', ...put('/log.xml', '<x/>') } } },
        ...change.version,
    }
    put('/versions.json', { latest: { release: '26.4.1', snapshot: '26.4.1' }, versions: [{ id: '26.4.1', type: 'release', ...put('/26.4.1.json', version) }] })
    const java = { type: 'file', executable: true, downloads: { raw: put('/java/bin/java', program) } }
    put('/java.json', { [windows ? 'windows-x64' : 'linux']: { 'java-test': [{ manifest: put('/java-files.json', { files: { bin: { type: 'directory' }, ...windows ? { 'bin/java.exe': java, 'bin/javaw.exe': java } : { 'bin/java': java } } }), version: { name: '25.0.5' } }] } })
    put('/fabric/26.4.1', [{ loader: { version: '0.20.1', stable: true } }])
    // the places of the server software
    const paper = Buffer.from('paper'); put('/paper.jar', paper)
    for (const [name, version] of [['paper', '26.4.1'], ['velocity', '4.4.1']]) { put(`/papermc/${name}`, { versions: { x: [version, `${version}-rc-1`] } }); put(`/papermc/${name}/versions/${version}/builds/latest`, { id: 94, channel: 'STABLE', downloads: { 'server:default': { url: `${base}/paper.jar`, size: paper.length, checksums: { sha256: sha(paper, 'sha256') } } } }) }
    put('/purpur', { versions: ['26.4', '26.4.1'] }); put('/purpur/26.4.1/latest', { build: '7', result: 'SUCCESS', md5: sha('purpur', 'md5') }); put('/purpur/26.4.1/7/download', 'purpur')
    put('/fabric-games', [{ version: '26.4.1', stable: true }]); put('/fabric/26.4.1/0.20.1/server/json', { mainClass: 'net.fabricmc.KnotServer', arguments: { game: [], jvm: [] }, libraries: [{ name: 'net.fabricmc:fabric-loader:0.20.1', url: `${base}/lib/` }] })
    const neo = '26.4.1.7-beta', way = `libraries/net/neoforged/neoforge/${neo}/${windows ? 'win' : 'unix'}_args.txt`; put('/neo-list', { versions: ['0.25w14craftmine.3-beta', '21.1.269', '26.4.1.6-beta', neo] }); put(`/neo/${neo}/neoforge-${neo}-installer.jar`, `make:${way}`); put(`/neo/${neo}/neoforge-${neo}-installer.jar.sha1`, sha(`make:${way}`))
    put('/forge-list', { promos: { '1.16.5-latest': '36.0.0', '26.4.1-latest': '68.0.4', '26.4.1-recommended': '68.0.3' } })
    put('/fabric/26.4.1/0.20.1/profile/json', { mainClass: 'net.fabricmc.Knot', arguments: { game: [], jvm: ['-DFabricMcEmu=x'] }, libraries: [{ name: 'net.fabricmc:fabric-loader:0.20.1', url: `${base}/lib/` }] })
    put('/lib/net/fabricmc/fabric-loader/0.20.1/fabric-loader-0.20.1.jar', 'loader'); put('/lib/net/fabricmc/fabric-loader/0.20.1/fabric-loader-0.20.1.jar.sha1', sha('loader'))

    const mod = (id, name, needs = []) => { const data = `mod ${id}`; put(`/cdn/${id}.jar`, data); put(`/mods/project/${id}/version`, [{ id: `v-${id}`, project_id: id, name, version_number: '1.0', version_type: 'release', loaders: ['fabric', 'paper'], game_versions: ['26.4.1'], dependencies: needs.map(x => ({ project_id: x, dependency_type: 'required' })), files: [{ primary: true, filename: `${id}.jar`, url: `${base}/cdn/${id}.jar`, size: data.length, hashes: { sha512: sha(data, 'sha512') } }] }]); return { id, slug: `the-${id}`, title: name, description: `About ${name}` } }
    const all = [mod('one', 'Mod one', ['api']), mod('api', 'The API'), mod('alone', 'Alone'), mod('sodium', 'Sodium')]
    files.set('/mods/projects', all); files.set('/mods/search', { total_hits: 1, hits: [{ project_id: 'one', title: 'Mod one', author: 'me', description: 'x', downloads: 5, icon_url: 'https://elsewhere.example/x.png' }] })

    put('/ms/token', { access_token: 'ms-key', refresh_token: 'ms-refresh' }); put('/ms/devicecode', { user_code: 'ABCD-EFGH', device_code: 'device', verification_uri: 'https://www.microsoft.com/link', expires_in: 900, interval: 0.02 })
    put('/xbox', { Token: 'xbox-key' }); put('/xsts', { Token: 'xsts-key', DisplayClaims: { xui: [{ uhs: 'hash' }] } })
    const key = 'minecraft-key-that-is-long-enough'
    put('/mc/authentication/login_with_xbox', { access_token: key, expires_in: 86400 }); put('/mc/entitlements/mcstore', { items: [{ name: 'game_minecraft' }, { name: 'product_minecraft' }] })
    put('/mc/minecraft/profile', { id: '0'.repeat(32), name: 'Tester', skins: [{ state: 'ACTIVE', url: 'http://textures.minecraft.net/texture/abc' }] })

    const home = await mkdtemp(join(tmpdir(), 'launcher-test-'))
    const seen = { opened: [], shown: [], problems: [] }
    const host = {
        // the browser: Microsoft sends it back to the address of the launcher
        browse: url => { seen.opened.push(url); const u = new URL(url); if (u.pathname === '/ms/authorize') setTimeout(() => (change.browser ?? (go => go({ code: 'the-code' })))(async more => { const back = new URL(u.searchParams.get('redirect_uri')); back.search = new URLSearchParams({ state: u.searchParams.get('state'), ...more }); seen.page = await fetch(back) }), 5) },
        online: () => change.online ?? true, copy: x => { seen.copied = x }, show: x => { seen.shown.push(x); return true }, trash: x => rm(x, { recursive: true }), safe: () => change.safe ?? true,
        close: x => Buffer.from(x).toString('base64'), open: x => Buffer.from(x, 'base64').toString(), front: () => {}, pickFolder: () => change.folder, pickJava: () => change.java, pickFile: what => change.picks?.[what], pickSave: name => change.save?.(name), licences: () => true, colours: () => true,
    }
    const make = async () => {
        const one = new Launcher({ home: join(home, 'home'), folder: join(home, 'games'), config: { clientId: '00000000-0000-0000-0000-000000000001' }, version: '0.1.0', host, sys, official: join(home, 'official'), addresses: {
            software: { papermc: `${base}/papermc`, purpur: `${base}/purpur`, fabricGames: `${base}/fabric-games`, neoforge: `${base}/neo`, neoforgeList: `${base}/neo-list`, forge: `${base}/forge`, forgeList: `${base}/forge-list` },
            versions: { manifest: `${base}/versions.json`, fabric: `${base}/fabric`, assets: `${base}/assets` }, java: `${base}/java.json`, mods: `${base}/mods`, modFiles: `${base}/cdn/`, hangar: { api: `${base}/hangar`, files: `${base}/hangar-files/` }, spigot: { api: `${base}/spiget`, files: `${base}/spiget-files/` },
            auth: { microsoft: `${base}/ms`, xbox: `${base}/xbox`, xsts: `${base}/xsts`, minecraft: `${base}/mc` } } })
        one.on('problem', x => seen.problems.push(x))
        // how much is free on the computer of the tests is not what they are about
        one.hosting.room = () => change.room ?? 8192
        return one.begin()
    }
    const launcher = await make()
    // Windows holds the files of a program for a moment after it has ended
    return { base, files, put, asked, rules, home, seen, key, host, make, launcher, close: async () => { await launcher.hosting.stopAll(); server.closeAllConnections(); server.close(); await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) } }
}
export const answer = (path, status, data, times = Infinity) => (url, body, r) => { if (url.pathname !== path || times-- <= 0) return false; r.statusCode = status; r.end(typeof data === 'string' ? data : JSON.stringify(data)); return true }
export const once = (thing, name) => new Promise(yes => thing.once(name, yes))
