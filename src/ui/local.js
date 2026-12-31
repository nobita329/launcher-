/* What every page about the servers on this computer needs: their states in words, start, stop and join, and their row. */
import { h, icon, button, iconButton, size } from './dom.js'
import { get, call, go, servers } from './store.js'
import { ask, attempt, blocks, menuAt, report, state, tile, toast } from './parts.js'

export const STATES = { running: ['ok', 'Online'], starting: ['wait', 'Starting'], stopping: ['wait', 'Stopping'], offline: ['off', 'Offline'], crashed: ['bad', 'Stopped with an error'], installing: ['wait', 'Being set up'], broken: ['bad', 'Not complete'] }
export const lightOf = one => state(...STATES[one.state])
export const find = id => servers()?.servers.find(x => x.id === id)
export const isOn = one => ['running', 'starting', 'stopping'].includes(one.state)
/* The usual port is not needed in an address */
export const door = (host, port) => port === 25565 ? host : `${host}:${port}`
export const friendsAddress = one => servers()?.lan ? door(servers().lan, one.port) : null
export const versionLine = one => one.proxy ? `${one.software} ${one.version}` : `${one.software}, Minecraft ${one.version}`
export const span = ms => { const m = Math.floor(ms / 60000); return m < 1 ? 'less than a minute' : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} d ${Math.floor(m % 1440 / 60)} h` }
export const gb = mb => `${(mb / 1024).toFixed(mb % 1024 ? 1 : 0)} GB`
export const copy = async (text, word = 'Address copied') => { if (await attempt('copy', text)) toast(word) }
export const chip = (address, title = 'Copy the address') => h('button', { type: 'button', class: 'chip', title, onclick: () => copy(address) }, h('span', {}, address), icon('copy'))

/* The EULA is between the player and Mojang, so he says yes to it himself */
export const eulaBox = () => { const box = h('input', { type: 'checkbox', id: 'eula' }); return { box, node: h('label', { class: 'check' }, box, h('span', {}, 'I have read the ', h('button', { type: 'button', class: 'plain', onclick: event => { event.preventDefault(); attempt('openEula') } }, 'Minecraft EULA'), ' and agree to it.')) } }
const eula = async one => {
    const { box, node } = eulaBox()
    const sure = await ask({ title: 'The Minecraft EULA', text: `Mojang asks everybody who runs a server to agree to it. ${one.name} starts after that.`, more: node, yes: 'Agree and start' })
    if (sure && !box.checked) toast('Tick the box to agree', 'bad')
    return sure && box.checked
}
/* true when the server is on its way */
export const startServer = async (one, more) => {
    report(null)
    try { return await call('host:start', one.id, more) }
    catch (error) {
        if (error.code === 'HOST_EULA') return await eula(one) && await attempt('host:agree', one.id, true) ? startServer(one, more) : false
        if (error.code === 'HOST_MEMORY') return await ask({ title: error.title, text: `${error.text} If you start it anyway, the computer can become very slow.`, yes: 'Start anyway' }) ? startServer(one, { force: true }) : false
        if (error.code === 'HOST_PORT') {
            const { port } = await call('host:offer')
            if (await ask({ title: error.title, text: `Port ${one.port} is taken. Port ${port} is free. Friends need the new address then.`, yes: `Use port ${port}` }) && await attempt('host:change', one.id, { port })) return startServer({ ...one, port }, more)
            return false
        }
        report(error)
        return false
    }
}
export const stopServer = async (one, word = 'Stop') => {
    if (one.players.length && !await ask({ title: `${word} ${one.name}?`, text: `${one.players.length === 1 ? 'One player is' : `${one.players.length} players are`} on it and will be sent off. The world is saved first.`, yes: word, bad: word === 'Stop' })) return
    attempt(word === 'Restart' ? 'host:restart' : 'host:stop', one.id)
}
/* Server and game in one go. What has to be added to the game is asked first */
export const joinOwn = async one => {
    const { account, job } = get()
    if (!account) { toast('Sign in with Microsoft first, then join', 'bad'); return go('signin') }
    if (job) return toast('Wait until the download is done', 'bad')
    const need = await attempt('host:needs', one.id)
    if (!need) return
    if (need.plain) {
        // This launcher starts the plain game and Fabric. Whether that fits here only the player knows
        if (!isOn(one) && !await startServer(one)) return
        return (await import('./screens/servers.js')).joinServer({ name: one.name, address: `127.0.0.1:${one.port}`, version: one.proxy ? null : one.version })
    }
    if (!need.instance || need.missing.length) {
        const list = need.missing.length > 0 && h('div', { class: 'picks' }, need.missing.map(x => h('div', { class: 'pick' }, h('span', { class: 'tile' }, icon('puzzle')), h('span', {}, h('b', {}, x.title), h('small', {}, size(x.size))))))
        if (!await ask({ title: `Join ${one.name}`, text: `${need.instance ? `${need.instance.name} needs` : `Your game gets a new instance for this server, with Minecraft ${one.version}${one.addons === 'mods' ? ' and Fabric' : ''}. Your other instances stay as they are.${need.missing.length ? ' It needs' : ''}`}${need.missing.length ? ` ${need.missing.length === 1 ? 'this mod' : `these ${need.missing.length} mods`} from the server:` : ''}`, more: list, yes: isOn(one) ? 'Join' : 'Start and join' })) return
    }
    if (!isOn(one) && !await startServer(one)) return
    const went = await attempt('host:join', one.id, true)
    if (went?.instance) go('home', { instance: went.instance })
}
export const deleteServer = async one => {
    if (!await ask({ title: `Delete ${one.name}?`, text: 'Its worlds, plugins, settings and backups go to the recycle bin of this computer.', yes: 'Delete server', bad: true })) return false
    if (!await attempt('host:remove', one.id)) return false
    toast('Server deleted'); return true
}
export const moreMenu = (one, gone = () => {}) => event => {
    const on = isOn(one)
    menuAt(event.currentTarget, [
        ['star', one.star ? 'No favourite any more' : 'Favourite', () => attempt('host:change', one.id, { star: !one.star })],
        ['folder', 'Open folder', () => attempt('host:folder', one.id)],
        ['archive', 'Back up now', async () => { if (await attempt('host:backup', one.id)) toast('Backup made') }, { disabled: !!get().job }],
        one.addons === 'mods' && one.kind === 'fabric' && ['send', 'Pack for friends', async () => { const made = await attempt('host:share', one.id); if (made) toast(`Saved with ${made.mods} mods`) }, { disabled: !!get().job }],
        ['copy', 'Copy without its worlds', async () => { const made = await attempt('host:twin', one.id); if (made) toast('Copied') }, { disabled: on || !!get().job }],
        ['trash', 'Delete server', async () => { if (await deleteServer(one)) gone() }, { bad: true, disabled: on }],
    ])
}
export const powerButtons = (one, big) => {
    const kind = big ? 'btn-main btn-big' : 'btn-main', busy = one.state === 'installing', play = !one.proxy && one.state !== 'stopping' && !busy && one.state !== 'broken'
    return [
        one.state === 'broken' && button('Install again', { icon: 'refresh', onclick: () => attempt('host:reinstall', one.id) }),
        ['offline', 'crashed'].includes(one.state) && button('Start', { icon: 'player-play', onclick: () => startServer(one) }),
        one.state === 'running' && button('Restart', { icon: 'refresh', onclick: () => stopServer(one, 'Restart') }),
        ['running', 'starting'].includes(one.state) && button('Stop', { icon: 'player-stop', kind: 'btn-bad', onclick: () => stopServer(one) }),
        one.state === 'stopping' && button('End it now', { icon: 'player-stop', kind: 'btn-bad', title: 'Without saving', onclick: async () => { if (await ask({ title: 'End it without saving?', text: 'The server is still saving. What was built in the last minutes can be lost.', yes: 'End it now', bad: true })) attempt('host:kill', one.id) } }),
        play && button(isOn(one) ? 'Join' : 'Start and join', { icon: 'device-gamepad-2', kind, onclick: () => joinOwn(one) }),
    ].filter(Boolean)
}

const meter = word => { const bar = blocks(), out = h('b'); return { node: h('div', { class: 'meter' }, h('span', {}, word), out, bar), set: (now, most, text) => { out.textContent = text; bar.set({ done: Math.min(now ?? 0, most), total: most || 1 }) } } }
/* One server as a row. `set` puts in what changed, so buttons keep the keyboard while numbers move */
export const localRow = id => {
    const light = h('span'), about = h('p', { class: 'hint' }), title = h('h3'), buttons = h('div', { class: 'row' }), doors = h('span'), cpu = meter('Processor'), memory = meter('Memory'), players = meter('Players'), meters = h('div', { class: 'meters' }, cpu.node, memory.node, players.node)
    let before = ''
    const set = () => {
        const one = find(id)
        if (!one) return
        light.replaceChildren(lightOf(one)); title.textContent = one.name
        about.textContent = `${versionLine(one)}${one.up ? `  ·  up for ${span(Date.now() - one.up)}` : one.problem ? `  ·  ${one.problem.text}` : ''}`
        meters.hidden = !['running', 'starting'].includes(one.state)
        cpu.set(one.cpu, 100, one.cpu === null ? '' : `${Math.round(one.cpu)}%`); memory.set(one.used, one.memory * 1048576, one.used === null ? '' : `${size(one.used)} of ${gb(one.memory)}`); players.set(one.players.length, one.most ?? 20, `${one.players.length}${one.most ? ` of ${one.most}` : ''}`)
        const key = `${one.state}${one.star}${one.port}${servers().lan}${!!get().job}`
        if (key === before) return
        before = key
        doors.replaceChildren(chip(one.state === 'running' && friendsAddress(one) ? friendsAddress(one) : `127.0.0.1:${one.port}`, 'Copy the address'))
        buttons.replaceChildren(...powerButtons(one), button('Manage', { icon: 'adjustments', 'aria-label': `Manage ${one.name}`, onclick: () => go('host', { id }) }), iconButton(`More for ${one.name}`, 'dots', { 'aria-haspopup': 'menu', onclick: event => moreMenu(find(id))(event) }))
    }
    set()
    return { set, node: h('li', { class: 'server local' }, h('div', { class: 'server-top' }, tile(id, 128), h('div', {}, title, h('div', { class: 'row' }, light, h('span', { class: 'badge' }, 'On this PC'), doors), about), buttons), meters) }
}
