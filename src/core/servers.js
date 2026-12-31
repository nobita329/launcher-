/* Servers to play on: the ones the player saved, and the question "who is online?" that the game itself asks in its list. */
import { randomBytes } from 'node:crypto'
import { resolveSrv } from 'node:dns/promises'
import { connect } from 'node:net'
import { join } from 'node:path'
import { LauncherError } from './errors.js'
import { load, save } from './files.js'
import { text } from './instances.js'

const ADDRESS = /^(\[[0-9a-f:.]{2,45}\]|[\p{L}\p{N}][\p{L}\p{N}_.-]{0,252})(?::(\d{1,5}))?$/iu
/* The address becomes a part of the command line of the game, so only what can be a name or a number gets through */
export const addressOf = value => {
    const found = ADDRESS.exec(typeof value === 'string' ? value.trim() : '')
    const port = found?.[2] === undefined ? null : Number(found[2])
    if (!found || port === 0 || port > 65535) throw new LauncherError('BAD_ADDRESS')
    return { address: found[0], host: found[1].replace(/^\[|\]$/g, ''), port }
}
/* A name without a port can point to another machine and port, as the game understands it too */
export const target = async ({ host, port }, look = resolveSrv) => {
    if (port) return { host, port }
    if (!/^[\d.]+$/.test(host) && !host.includes(':')) {
        const [first] = await Promise.race([look(`_minecraft._tcp.${host}`).catch(() => []), new Promise(go => setTimeout(go, 3000, []).unref())])
        if (first?.name) return { host: first.name, port: first.port }
    }
    return { host, port: 25565 }
}

const number = value => { const out = []; let n = value >>> 0; do { out.push(n > 127 ? n & 127 | 128 : n); n >>>= 7 } while (n); return Buffer.from(out) }
const packet = (...parts) => { const data = Buffer.concat(parts); return Buffer.concat([number(data.length), data]) }
const word = value => { const data = Buffer.from(value); return Buffer.concat([number(data.length), data]) }
/* Reads a number of variable length: [value, where it ends], or null when it is not all there yet */
const take = (data, at) => { let value = 0; for (let i = 0; i < 5; i++) { if (at + i >= data.length) return null; value |= (data[at + i] & 127) << 7 * i; if (!(data[at + i] & 128)) return [value >>> 0, at + i + 1] } throw new LauncherError('SERVER_DOWN', 'This is no Minecraft server') }

/* The message of a server comes as text with colour codes or as a tree of parts. Only the words are kept */
export const words = part => {
    const read = (x, deep = 0) => deep > 12 || x === null || x === undefined ? '' : typeof x === 'string' ? x : Array.isArray(x) ? x.map(y => read(y, deep + 1)).join('') : `${read(x.text ?? x.translate, deep + 1)}${read(x.extra, deep + 1)}`
    return read(part).replace(/§./gu, '').replace(/[^\S\n]+/g, ' ').split('\n').map(x => x.trim()).filter(Boolean).join('\n').slice(0, 300)
}
const MOST = 1e6
export const ping = async (address, { wait = 5000, look } = {}) => {
    const { host, port } = await target(addressOf(address), look)
    return new Promise((yes, no) => {
        const line = connect({ host, port, noDelay: true })
        const end = (run, value) => { clearTimeout(timer); line.destroy(); run(value) }
        const timer = setTimeout(() => end(no, new LauncherError('OFFLINE', `${host} does not answer`)), wait)
        let data = Buffer.alloc(0), asked = 0
        line.once('error', error => end(no, new LauncherError('OFFLINE', `${host}: ${error.code ?? error.message}`)))
        line.once('close', () => end(no, new LauncherError('OFFLINE', `${host} closed the line`)))
        line.once('connect', () => {
            const door = Buffer.alloc(2); door.writeUInt16BE(port)
            asked = performance.now()
            line.write(Buffer.concat([packet(number(0), number(-1), word(host), door, number(1)), packet(number(0))]))
        })
        line.on('data', more => {
            data = Buffer.concat([data, more])
            try {
                if (data.length > MOST) throw new LauncherError('SERVER_DOWN', `${host} sent too much`)
                const size = take(data, 0)
                if (!size || data.length < size[1] + size[0]) return
                const kind = take(data, size[1]), long = take(data, kind[1])
                const answer = JSON.parse(data.toString('utf8', long[1], long[1] + long[0]))
                end(yes, {
                    online: true, time: Math.max(1, Math.round(performance.now() - asked)), text: words(answer.description), version: words(answer.version?.name).slice(0, 40),
                    players: Number(answer.players?.online) || 0, most: Number(answer.players?.max) || 0, icon: /^data:image\/png;base64,[\w+/=\s]{1,200000}$/.test(answer.favicon ?? '') ? answer.favicon.replace(/\s/g, '') : null,
                })
            } catch (error) { end(no, error instanceof LauncherError ? error : new LauncherError('SERVER_DOWN', `${host} is no Minecraft server`)) }
        })
    })
}

export class Servers {
    constructor(home) { this.path = join(home, 'servers.json') }
    async list() {
        const all = await load(this.path, [])
        return (Array.isArray(all) ? all : []).flatMap(x => { try { return [{ id: String(x.id), name: text(x.name), address: addressOf(x.address).address }] } catch { return [] } })
    }
    async add({ name, address }) {
        const clean = addressOf(address).address, all = await this.list()
        const one = { id: randomBytes(6).toString('hex'), name: text(name || clean), address: clean }
        await save(this.path, [...all.filter(x => x.address !== clean), one])
        return one
    }
    async remove(id) { await save(this.path, (await this.list()).filter(x => x.id !== id)); return true }
}
