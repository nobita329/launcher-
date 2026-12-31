/* The skins of the player: a small shelf on this computer, and the official way to wear one. Only Mojang decides what an
   account wears, so putting one on needs the sign-in with Microsoft. */
import { randomBytes } from 'node:crypto'
import { copyFile, mkdir, readFile, rm, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { HOSTS } from './auth.js'
import { LauncherError } from './errors.js'
import { load, save } from './files.js'
import { request } from './net.js'

const ID = /^[0-9a-f]{12}$/
const HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
/* A PNG picture says its size right at the beginning */
export const isSkin = data => data.length > 33 && data.subarray(0, 8).equals(HEAD) && data.toString('latin1', 12, 16) === 'IHDR' && data.readUInt32BE(16) === 64 && [32, 64].includes(data.readUInt32BE(20))
const texture = url => { const safe = String(url ?? '').replace(/^http:/, 'https:'); return /^https:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]+$/.test(safe) ? safe : null }

export class Skins {
    constructor(home, hosts = {}) { this.folder = join(home, 'skins'); this.api = hosts.minecraft ?? HOSTS.minecraft }
    async all() { return (await load(join(this.folder, 'skins.json'), []).catch(() => [])).filter(x => ID.test(x?.id ?? '')) }
    async list() {
        const out = []
        for (const { id, name, slim } of await this.all()) { const data = await readFile(join(this.folder, `${id}.png`)).catch(() => null); if (data) out.push({ id, name: String(name).slice(0, 40), slim: !!slim, picture: `data:image/png;base64,${data.toString('base64')}` }) }
        return out
    }
    async add(path, slim) {
        if ((await stat(path)).size > 1e5 || !isSkin(await readFile(path))) throw new LauncherError('SKIN_BAD')
        const id = randomBytes(6).toString('hex')
        await mkdir(this.folder, { recursive: true }); await copyFile(path, join(this.folder, `${id}.png`))
        await save(join(this.folder, 'skins.json'), [{ id, name: basename(path).replace(/\.png$/i, '').slice(0, 40), slim: !!slim }, ...await this.all()].slice(0, 200))
        return id
    }
    async change(id, slim) { await save(join(this.folder, 'skins.json'), (await this.all()).map(x => x.id === id ? { ...x, slim: !!slim } : x)); return true }
    async remove(id) { if (!ID.test(id ?? '')) throw new LauncherError('BAD_INPUT', 'skin'); await save(join(this.folder, 'skins.json'), (await this.all()).filter(x => x.id !== id)); await rm(join(this.folder, `${id}.png`), { force: true }); return true }

    /* ---- the account ---- */
    async tell(token, method, way, body, headers) {
        const answer = await request(`${this.api}/minecraft/profile${way}`, { method, body, headers: { authorization: `Bearer ${token}`, ...headers } })
        if (answer.status === 401) throw new LauncherError('SIGN_IN_AGAIN')
        if (!answer.ok) { const text = (await answer.text()).slice(0, 200); throw new LauncherError(answer.status === 400 ? 'SKIN_BAD' : 'SERVER_DOWN', `Minecraft answered ${answer.status}: ${text}`) }
        const x = await answer.json().catch(() => ({})), active = x.skins?.find(y => y.state === 'ACTIVE')
        return { skin: texture(active?.url), slim: active?.variant === 'SLIM', capes: (x.capes ?? []).filter(y => typeof y.id === 'string').map(y => ({ id: y.id, name: String(y.alias ?? 'Cape').slice(0, 40), on: y.state === 'ACTIVE', picture: texture(y.url) })) }
    }
    worn(token) { return this.tell(token, 'GET', '') }
    async wear(token, id) {
        const one = (await this.all()).find(x => x.id === id)
        if (!one) throw new LauncherError('BAD_INPUT', 'skin')
        const form = new FormData(); form.set('variant', one.slim ? 'slim' : 'classic'); form.set('file', new Blob([await readFile(join(this.folder, `${id}.png`))], { type: 'image/png' }), 'skin.png')
        return this.tell(token, 'POST', '/skins', form)
    }
    usual(token) { return this.tell(token, 'DELETE', '/skins/active') }
    async cape(token, id) {
        if (id === null) return this.tell(token, 'DELETE', '/capes/active')
        if (!/^[\w-]{1,64}$/.test(id ?? '')) throw new LauncherError('BAD_INPUT', 'cape')
        return this.tell(token, 'PUT', '/capes/active', JSON.stringify({ capeId: id }), { 'content-type': 'application/json' })
    }
}
