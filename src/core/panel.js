/* The servers of the player at Radhey Host. The panel is asked the same way as its own pages ask it, with the sign-in the
   player made in the panel inside the launcher. The launcher itself never sees a password and keeps no key. */
import { LauncherError } from './errors.js'

const ID = /^[a-z0-9]{8}$/i
const WAY = /^[a-z0-9-]{1,32}$/
const idOf = id => { if (!ID.test(id ?? '')) throw new LauncherError('BAD_INPUT', 'server'); return id }
/* Google lets nobody sign in inside another program. It opens in the browser of the player then, and for that the panel needs
   a small addition (the folder `server` of this project), which it mentions in its page */
export const OUTSIDE = ['google']
const mb = value => Number(value) > 0 ? Number(value) * 1048576 : 0

/* Server Expiry of the theme. An address in it is only passed on when it is a plain one */
const timerOf = x => { const ends = Date.parse(x?.ends_at ?? ''); return x && ends ? { ends, soon: Number(x.soon_days) || 0, held: !!x.suspended, gone: Date.parse(x.deletes_at ?? '') || null, contact: String(x.contact ?? '').slice(0, 200) || null } : null }

export class Panel {
    /* `ask(path, options)` is a fetch that carries the sign-in of the panel */
    constructor(ask) { this.fetch = ask }
    async ask(path, { body } = {}) {
        let answer
        try { answer = await this.fetch(path, { method: body ? 'POST' : 'GET', body }) } catch (error) { throw new LauncherError('OFFLINE', String(error?.message ?? error)) }
        if (answer.status === 401 || answer.status === 419) throw new LauncherError('PANEL_SIGN_IN')
        const text = await answer.text()
        let data = null
        try { data = text ? JSON.parse(text) : null } catch { throw new LauncherError(answer.status === 403 ? 'PANEL_REFUSED' : 'SERVER_DOWN', `The panel answered ${answer.status} with something unreadable`) }
        const why = data?.errors?.[0]?.detail
        if (answer.status >= 500) throw new LauncherError('SERVER_DOWN', why ?? `The panel answered ${answer.status}`)
        if (answer.status >= 400) throw new LauncherError('PANEL_REFUSED', why ?? `The panel answered ${answer.status}`)
        return data
    }
    /* The accounts at other sites that open the panel (Admin, Social Login of the theme). They stand in its sign-in page */
    async ways() {
        const answer = await this.fetch('/auth/login', { accept: 'text/html' }).catch(error => { throw new LauncherError('OFFLINE', String(error?.message ?? error)) })
        try {
            const { providers = [], launcher = false } = JSON.parse(/window\.SiteConfiguration\s*=\s*(\{.*\});?[ \t\r]*$/m.exec(await answer.text())[1]).social ?? {}
            return providers.filter(x => WAY.test(x?.id ?? '') && (launcher === true || !OUTSIDE.includes(x.id))).slice(0, 8).map(x => ({ id: x.id, name: String(x.name ?? x.id).slice(0, 40), icon: /^[MmLlHhVvCcSsQqTtAaZz0-9 ,.eE+-]{2,8000}$/.test(x.icon ?? '') ? x.icon : null }))
        } catch { return [] }
    }
    /* Where to go for the sign-in with such an account, asked the same way as the button in the panel asks. `port` is the door of
       the launcher when it happens in the browser, `more` is for somebody who is signed in and only connects another account */
    async connect(id, port, more) {
        if (!WAY.test(id ?? '')) throw new LauncherError('BAD_INPUT', 'way')
        await this.ask('/sanctum/csrf-cookie')
        const url = (await this.ask(`${more ? '/api/client/account' : '/auth'}/social/${id}`, { body: port ? { launcher: port } : {} }))?.url
        if (typeof url !== 'string') throw new LauncherError('SERVER_DOWN', 'The panel named no address for the sign-in')
        return url
    }
    async account() {
        const x = (await this.ask('/api/client/account'))?.attributes ?? {}
        // A panel without the theme does not know this address
        const links = (await this.ask('/api/client/account/social').catch(() => null))?.data ?? []
        return { name: String(x.username || x.email || 'Signed in').slice(0, 80), user: /^[\w.-]{1,120}$/.test(x.username ?? '') ? x.username : null, links: links.filter(y => y?.account).map(y => ({ name: String(y.name).slice(0, 40), account: String(y.account).slice(0, 80) })) }
    }
    async list() {
        const all = []
        for (let page = 1, last = 1; page <= last && page <= 10; page++) {
            const answer = await this.ask(`/api/client?per_page=50&page=${page}`)
            last = answer?.meta?.pagination?.total_pages ?? 1
            for (const { attributes: x } of answer?.data ?? []) {
                if (!ID.test(x?.identifier ?? '')) continue
                const doors = x.relationships?.allocations?.data?.map(y => y.attributes) ?? []
                const door = doors.find(y => y.is_default) ?? doors[0]
                all.push({
                    id: x.identifier, name: String(x.name ?? x.identifier).slice(0, 80), node: String(x.node ?? ''), address: door ? `${door.ip_alias || door.ip}:${door.port}` : null,
                    // suspended, installing and the like. Nothing can be started then
                    held: x.is_suspended || x.status === 'suspended' ? 'Suspended' : x.is_node_under_maintenance ? 'Maintenance' : x.is_installing || x.status === 'installing' ? 'Installing' : x.is_transferring ? 'Moving' : x.status ? 'Not ready' : null,
                    game: (x.egg_features ?? []).some(y => y === 'eula' || y === 'java_version') || /\.jar\b/.test(x.invocation ?? ''),
                    // What the theme says about it: which add-ons are switched on, and until when it is paid
                    minecraft: x.game === 'minecraft', addons: (Array.isArray(x.addons) ? x.addons : []).filter(y => WAY.test(y)).slice(0, 40), timer: timerOf(x.timer), owner: !!x.server_owner,
                    far: x.sftp_details?.ip ? { host: String(x.sftp_details.ip).slice(0, 253), port: Number(x.sftp_details.port) || 2022 } : null,
                    memory: mb(x.limits?.memory), disk: mb(x.limits?.disk), cpu: Number(x.limits?.cpu) || 0,
                })
            }
        }
        return all
    }
    async load(id) {
        const x = (await this.ask(`/api/client/servers/${idOf(id)}/resources`))?.attributes
        const now = x?.resources ?? {}
        return { state: ['running', 'starting', 'stopping'].includes(x?.current_state) ? x.current_state : 'offline', cpu: Number(now.cpu_absolute) || 0, memory: Number(now.memory_bytes) || 0, disk: Number(now.disk_bytes) || 0, up: Number(now.uptime) || 0 }
    }
    async power(id, signal) {
        if (!['start', 'stop', 'restart'].includes(signal)) throw new LauncherError('BAD_INPUT', 'signal')
        await this.ask(`/api/client/servers/${idOf(id)}/power`, { body: { signal } })
        return true
    }
}
