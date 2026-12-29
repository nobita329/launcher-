/* A small copy of the outside world for the tests: Mojang, Fabric, Modrinth, Microsoft, Xbox and Minecraft on one local server.
   The "Java" it hands out is a shell script that writes down how it was called. */
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Launcher } from '../src/core/launcher.js'

export const sha = (data, kind = 'sha1') => createHash(kind).update(data).digest('hex')
const JAVA = `#!/bin/sh
if [ "$1" = "-version" ]; then echo 'openjdk version "25.0.5"' >&2; exit 0; fi
for x in "$@"; do echo "$x"; done > "$PWD/called.txt"
echo "started"
case "$PWD" in *crash*) echo "a line of the game"; exit 1;; *little*) echo "Error: Could not reserve enough space for object heap"; exit 1;; *long*) exec sleep 30;; esac
exit 0
`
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
        downloads: { client: put('/client.jar', 'the game') },
        libraries: [{ name: 'a:b:1', downloads: { artifact: { path: 'a/b/1/b-1.jar', ...lib } } }, { name: 'w:w:1', rules: [{ action: 'allow', os: { name: 'osx' } }], downloads: { artifact: { path: 'w/w/1/w-1.jar', ...other } } }],
        arguments: { 'default-user-jvm': [{ value: ['-XX:+UseZGC'] }], jvm: ['-Djava.library.path=${natives_directory}/java', '-cp', '${classpath}'],
            game: ['--username', '${auth_player_name}', '--uuid', '${auth_uuid}', '--accessToken', '${auth_access_token}', { rules: [{ action: 'allow', features: { is_demo_user: true } }], value: '--demo' }] },
        logging: { client: { argument: '-Dlog4j.configurationFile=${path}', file: { id: 'log.xml', ...put('/log.xml', '<x/>') } } },
        ...change.version,
    }
    put('/versions.json', { latest: { release: '26.4.1', snapshot: '26.4.1' }, versions: [{ id: '26.4.1', type: 'release', ...put('/26.4.1.json', version) }] })
    const java = put('/java/bin/java', JAVA)
    put('/java.json', { linux: { 'java-test': [{ manifest: put('/java-files.json', { files: { bin: { type: 'directory' }, 'bin/java': { type: 'file', executable: true, downloads: { raw: java } } } }), version: { name: '25.0.5' } }] } })
    put('/fabric/26.4.1', [{ loader: { version: '0.20.1', stable: true } }])
    put('/fabric/26.4.1/0.20.1/profile/json', { mainClass: 'net.fabricmc.Knot', arguments: { game: [], jvm: ['-DFabricMcEmu=x'] }, libraries: [{ name: 'net.fabricmc:fabric-loader:0.20.1', url: `${base}/lib/` }] })
    put('/lib/net/fabricmc/fabric-loader/0.20.1/fabric-loader-0.20.1.jar', 'loader'); put('/lib/net/fabricmc/fabric-loader/0.20.1/fabric-loader-0.20.1.jar.sha1', sha('loader'))

    const mod = (id, name, needs = []) => { const data = `mod ${id}`; put(`/cdn/${id}.jar`, data); put(`/mods/project/${id}/version`, [{ id: `v-${id}`, project_id: id, name, version_number: '1.0', version_type: 'release', loaders: ['fabric'], game_versions: ['26.4.1'], dependencies: needs.map(x => ({ project_id: x, dependency_type: 'required' })), files: [{ primary: true, filename: `${id}.jar`, url: `${base}/cdn/${id}.jar`, size: data.length, hashes: { sha512: sha(data, 'sha512') } }] }]); return { id, title: name, description: `About ${name}` } }
    const all = [mod('one', 'Mod one', ['api']), mod('api', 'The API'), mod('alone', 'Alone')]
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
        close: x => Buffer.from(x).toString('base64'), open: x => Buffer.from(x, 'base64').toString(), front: () => {}, pickFolder: () => change.folder, pickJava: () => change.java, licences: () => true, colours: () => true,
    }
    const make = async () => {
        const one = new Launcher({ home: join(home, 'home'), folder: join(home, 'games'), config: { clientId: '00000000-0000-0000-0000-000000000001' }, version: '0.1.0', host, sys: { os: 'linux', arch: 'x86_64', version: '6.1' }, addresses: {
            versions: { manifest: `${base}/versions.json`, fabric: `${base}/fabric`, assets: `${base}/assets` }, java: `${base}/java.json`, mods: `${base}/mods`, modFiles: `${base}/cdn/`,
            auth: { microsoft: `${base}/ms`, xbox: `${base}/xbox`, xsts: `${base}/xsts`, minecraft: `${base}/mc` } } })
        one.on('problem', x => seen.problems.push(x))
        return one.begin()
    }
    return { base, files, put, asked, rules, home, seen, key, make, launcher: await make(), close: async () => { server.closeAllConnections(); server.close(); await rm(home, { recursive: true, force: true }) } }
}
export const answer = (path, status, data, times = Infinity) => (url, body, r) => { if (url.pathname !== path || times-- <= 0) return false; r.statusCode = status; r.end(typeof data === 'string' ? data : JSON.stringify(data)); return true }
export const once = (thing, name) => new Promise(yes => thing.once(name, yes))
