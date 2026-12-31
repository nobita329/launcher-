/* Two parts of the page Hosting: the servers of the player at Radhey Host, with start and stop, and the ones the player saved.
   Join starts the game and goes straight in. */
import { h, icon, button, iconButton, day, mark } from '../dom.js'
import { get, call, go } from '../store.js'
import { attempt, ask, blocks, dialog, friends, notice, problemPlace, state, tile, toast, versionOf } from '../parts.js'
import { newInstance } from './new.js'

const gb = bytes => bytes >= 1073741824 ? `${(bytes / 1073741824).toFixed(bytes % 1073741824 ? 1 : 0)} GB` : `${Math.round(bytes / 1048576)} MB`
const STATES = { running: ['ok', 'Running'], starting: ['wait', 'Starting'], stopping: ['wait', 'Stopping'], offline: ['off', 'Offline'] }

/* ---- join ---- */
// Servers that let many versions in name several, and then none of them is the one
const plainVersion = text => { const all = (text ?? '').match(/\d+\.\d+(?:\.\d+)?/g) ?? []; return all.length === 1 ? all[0] : null }
const enter = (one, address) => { attempt('play', one.id, address); go('home', { instance: one.id }) }
/* `at` is the instance that is chosen already: it is taken when its version fits */
export const joinServer = ({ name, address, version, at }) => {
    const { account, instances, job } = get()
    if (!account) { toast('Sign in with Microsoft first, then join', 'bad'); return go('signin') }
    if (job) return toast('Wait until the download is done', 'bad')
    const wish = plainVersion(version)
    const fits = instances.filter(x => x.version === wish)
    const one = fits.length === 1 ? fits[0] : fits.find(x => x.id === at)
    if (one) return enter(one, address)
    const list = [...fits, ...instances.filter(x => x.version !== wish)]
    dialog(close => h('div', {}, h('header', {}, h('h2', {}, `Join ${name}`), h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: close }, icon('x'))),
        h('div', { class: 'body' }, h('p', { class: 'hint' }, wish ? `The server says it runs ${version}. ${fits.length ? 'These instances fit.' : 'None of your instances has this version. Some servers let other versions in too.'}` : version ? `The server says: ${version}. Choose the instance to join with.` : 'Choose the instance to join with. Its version has to fit the server.'),
            list.length > 0 && h('div', { class: 'picks' }, list.map(x => h('button', { type: 'button', class: 'pick', onclick: () => { close(); enter(x, address) } }, tile(x.id, 72), h('span', {}, h('b', {}, x.name), h('small', {}, versionOf(x))), x.version === wish && state('ok', 'Fits'))))),
        h('footer', {}, button('Cancel', { kind: 'btn-quiet', onclick: close }), button(wish && !fits.length ? `New instance with ${wish}` : 'New instance', { icon: 'plus', kind: list.length && fits.length ? '' : 'btn-main', onclick: () => { close(); newInstance({ version: wish, name, then: one => enter(one, address) }) } }))))
}
const copy = async address => { if (await attempt('copy', address)) toast('Address copied') }
const chip = address => h('button', { type: 'button', class: 'chip', title: 'Copy the address', onclick: () => copy(address) }, h('span', {}, address), icon('copy'))

/* ---- at Radhey Host. What was seen last stays, so the page is full at once when somebody comes back ---- */
const mine = { step: 'new', list: [], loads: new Map(), problem: null, ways: null }
export const known = () => mine.list
/* How many there are and how many run, or null while nobody is signed in */
export const cloudNumbers = () => mine.step === 'ready' ? { all: mine.list.length, on: mine.list.filter(x => mine.loads.get(x.id)?.state === 'running').length } : null
/* The sign-in is done, so the page asks anew instead of showing the invitation once more */
export const joined = () => { mine.step = 'new' }
/* One sign-in with an account the player has already. The page of the panel shows it, and comes back here by itself */
const connect = way => h('button', { type: 'button', class: way.first ? 'btn btn-main' : 'btn', onclick: async event => { const from = event.currentTarget; from.disabled = true; if (await attempt('panelConnect', way.id)) go('panel'); else from.disabled = false } }, way.icon && mark(way.icon, 'brand-mark'), `Continue with ${way.name}`)
const invite = () => {
    // The account of the website first: it opens billing in the same go
    const shop = mine.ways?.find(x => x.id === 'paymenter'), ways = shop ? [shop, ...mine.ways.filter(x => x !== shop)] : mine.ways ?? []
    return h('section', { class: 'plate' }, h('div', { class: 'none' }, friends('wave'), h('b', {}, 'Connect your panel'), h('p', {}, 'Sign in once. Your servers appear here with their load, and you can start, stop and join them.'),
        h('div', { class: 'row ways-in' }, ways.map((x, i) => connect({ ...x, first: !i })), button('Use email and password', { icon: 'login', kind: ways.length ? 'btn-quiet' : 'btn-main', onclick: () => go('panel') })),
        h('p', { class: 'hint' }, `${shop ? `${shop.name} is your account at Radhey Host, and opens Billing too. ` : ''}The launcher never sees a password.`)))
}
/* The invitation, and the ways to sign in as soon as the panel has named them */
export const panelDoor = () => {
    const node = h('div', { class: 'stack' }, invite())
    if (!mine.ways) call('panelWays').then(found => { mine.ways = found; node.replaceChildren(invite()) }).catch(() => {})
    return node
}
const meter = word => {
    const bar = blocks(), out = h('b')
    const node = h('div', { class: 'meter' }, h('span', {}, word), out, bar)
    // Without a limit there is nothing to fill
    return { node, set: (now, most, text) => { out.textContent = text; bar.set({ done: most ? Math.min(now, most) : 0, total: most || 1 }) } }
}
const row = (one, alone) => {
    const light = h('span'), buttons = h('div', { class: 'row' }), cpu = meter('CPU'), memory = meter('Memory'), disk = meter('Disk')
    let before = ''
    const power = async (signal, word) => {
        if (signal !== 'start' && !await ask({ title: `${word} ${one.name}?`, text: signal === 'stop' ? 'Everybody who plays on it is sent off. The world is saved first.' : 'Everybody who plays on it is sent off for a moment.', yes: word, bad: signal === 'stop' })) return
        if (await attempt('panelPower', one.id, signal)) { toast(signal === 'start' ? `${one.name} starts` : signal === 'stop' ? `${one.name} stops` : `${one.name} restarts`); setTimeout(() => look(one), 1500) }
    }
    const set = () => {
        const now = mine.loads.get(one.id), kind = one.held ? ['bad', one.held] : now ? STATES[now.state] : ['wait', 'Asking']
        light.replaceChildren(state(...kind))
        cpu.set(now?.cpu ?? 0, one.cpu, now ? `${Math.round(now.cpu)}%${one.cpu ? ` of ${one.cpu}%` : ''}` : '')
        memory.set(now?.memory ?? 0, one.memory, now ? `${gb(now.memory)}${one.memory ? ` of ${gb(one.memory)}` : ''}` : '')
        disk.set(now?.disk ?? 0, one.disk, now ? `${gb(now.disk)}${one.disk ? ` of ${gb(one.disk)}` : ''}` : '')
        // The buttons are made anew only when they change, so the keyboard keeps its place
        const key = one.held ?? now?.state ?? ''
        if (key === before) return
        before = key
        const on = now?.state === 'running'
        buttons.replaceChildren(...[
            !one.held && now?.state === 'offline' && button('Start', { icon: 'player-play', onclick: () => power('start') }),
            !one.held && on && button('Restart', { icon: 'refresh', onclick: () => power('restart', 'Restart') }),
            !one.held && now && now.state !== 'offline' && button('Stop', { icon: 'player-stop', kind: 'btn-bad', onclick: () => power('stop', 'Stop') }),
            alone ? button('Console', { icon: 'terminal-2', onclick: () => go('panel', { way: `/server/${one.id}` }) }) : iconButton('Console', 'terminal-2', { onclick: () => go('panel', { way: `/server/${one.id}` }) }),
            !alone && button('Manage', { icon: 'adjustments', 'aria-label': `Manage ${one.name}`, onclick: () => go('cloud', { id: one.id }) }),
            one.game && one.address && button('Join', { icon: 'device-gamepad-2', kind: 'btn-main', disabled: !on, onclick: async () => { const seen = await call('ping', one.address).catch(() => null); joinServer({ name: one.name, address: one.address, version: seen?.version }) } }),
        ].filter(Boolean))
    }
    set()
    return { set, node: h('li', { class: 'server' }, h('div', { class: 'server-top' }, tile(one.id, 128), h('div', {}, h('h3', {}, one.name), h('div', { class: 'row' }, light, h('span', { class: 'badge' }, 'Radhey Host'), one.address && chip(one.address), !alone && one.timer && (one.timer.held || one.timer.ends - Date.now() < Math.max(1, one.timer.soon) * 864e5) && state(one.timer.held || one.timer.ends < Date.now() ? 'bad' : 'wait', one.timer.held || one.timer.ends < Date.now() ? 'Time is over' : `Ends ${day(one.timer.ends)}`))), buttons),
        h('div', { class: 'meters' }, cpu.node, memory.node, disk.node)) }
}
let rows = new Map()
const look = async one => {
    if (one.held) return
    try { mine.loads.set(one.id, await call('panelLoad', one.id)) } catch (error) { if (error.code === 'PANEL_SIGN_IN') { mine.step = 'out'; return } }
    rows.get(one.id)?.set()
}
const refresh = async () => {
    try { mine.list = await call('panelServers'); mine.step = 'ready'; mine.problem = null }
    catch (error) { mine.step = error.code === 'PANEL_SIGN_IN' ? 'out' : 'failed'; mine.problem = error; if (mine.step === 'out') { mine.list = []; mine.loads.clear() } }
}

/* for the page of one of them */
export { row as cloudRow, look as lookAt, refresh as refreshCloud }

/* ---- saved ---- */
const pings = new Map()
const savedRow = (one, at, gone) => {
    const picture = h('span', { class: 'tile' }, icon('server-2')), about = h('small', {}, 'Asking the server'), light = h('span')
    const set = () => {
        const now = pings.get(one.address)
        if (!now) return
        light.replaceChildren(now.online ? state('ok', `${now.players} of ${now.most}`) : state('off', 'No answer'))
        about.textContent = now.online ? [now.text.split('\n')[0], now.version, `${now.time} ms`].filter(Boolean).join('  ·  ') : one.address
        if (now.icon) picture.replaceChildren(h('img', { src: now.icon, alt: '' }))
    }
    set()
    return { set, node: h('li', { class: 'unit saved' }, picture, h('div', { class: 'open' }, h('b', {}, one.name), about), light, h('div', { class: 'row' }, iconButton(`Copy the address of ${one.name}`, 'copy', { onclick: () => copy(one.address) }), iconButton(`Remove ${one.name}`, 'trash', { onclick: () => gone(one) }), button('Join', { icon: 'device-gamepad-2', 'aria-label': `Join ${one.name}`, onclick: () => joinServer({ ...one, at, version: pings.get(one.address)?.version }) }))) }
}
export const addServer = done => {
    const name = h('input', { class: 'input', id: 'server-name', maxlength: 40, placeholder: 'Friends SMP', autocomplete: 'off', spellcheck: 'false' })
    const address = h('input', { class: 'input', id: 'server-address', maxlength: 260, placeholder: 'play.example.com', autocomplete: 'off', spellcheck: 'false' })
    const trouble = h('div')
    dialog(close => h('form', { method: 'dialog', onsubmit: async event => {
        event.preventDefault()
        try { await call('addServer', { name: name.value.trim(), address: address.value }); close(); toast('Server saved'); done?.() } catch (error) { trouble.replaceChildren(notice(error)); address.focus() }
    } }, h('header', {}, h('h2', {}, 'Add a server'), h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: close }, icon('x'))),
    h('div', { class: 'body' }, h('div', { class: 'field' }, h('label', { for: 'server-address' }, 'Address'), address), h('div', { class: 'field' }, h('label', { for: 'server-name' }, 'Name'), name), trouble),
    h('footer', {}, button('Cancel', { kind: 'btn-quiet', onclick: close }), h('button', { class: 'btn btn-main' }, 'Save server'))))
}

/* `changed` runs after every look at the panel, `fits(state)` says which rows are shown */
export const cloudPart = ({ changed = () => {}, quiet } = {}) => {
    let alive = true, turn = 0, fits = () => true
    const node = h('div', { class: 'stack' })
    const sift = () => rows.forEach((x, id) => { x.node.hidden = !fits(mine.loads.get(id)?.state) })
    const draw = () => {
        rows = new Map()
        if (quiet) return
        if (mine.step === 'out') node.replaceChildren(panelDoor())
        else if (mine.step === 'new') node.replaceChildren(h('section', { class: 'plate' }, h('div', { class: 'none' }, icon('refresh', 'spin'), h('p', {}, 'Asking the panel'))))
        else if (mine.step === 'failed' && !mine.list.length) node.replaceChildren(notice(mine.problem, { action: button('Try again', { icon: 'refresh', onclick: () => tick(true) }) }))
        else if (!mine.list.length) node.replaceChildren(h('section', { class: 'plate' }, h('div', { class: 'none' }, h('b', {}, 'No server at Radhey Host yet'), h('p', {}, 'What you order there appears here.'), button('See the plans', { onclick: () => go('billing', { way: '/minecraft' }) }))))
        else { node.replaceChildren(h('ul', { class: 'servers' }, mine.list.map(one => { const x = row(one); rows.set(one.id, x); return x.node }))); sift() }
    }
    const stamp = () => `${mine.step}${mine.list.map(x => x.id + x.held)}`
    const tick = async full => {
        if (!alive || document.hidden) return
        const before = stamp()
        if (full || turn % 6 === 0) { await refresh(); if (alive && before !== stamp()) draw() }
        if (mine.step === 'ready') { await Promise.all(mine.list.slice(0, 25).map(look)); if (alive && mine.step === 'out') draw() }
        turn++
        if (alive) { sift(); changed() }
    }
    draw(); tick(true)
    const clock = setInterval(tick, 8000)
    return { node, stop: () => { alive = false; clearInterval(clock) }, filter: run => { fits = run; sift() } }
}

export const savedPart = ({ at } = {}) => {
    let alive = true, saved = [], lines = []
    const node = h('div', { class: 'stack' })
    const draw = () => {
        lines = saved.map(one => savedRow(one, at, async x => { if (await ask({ title: `Remove ${x.name}?`, text: 'Only from this list. The server itself stays as it is.', yes: 'Remove' })) { await attempt('removeServer', x.id); await read() } }))
        node.replaceChildren(saved.length ? h('ul', { class: 'units' }, lines.map(x => x.node)) : h('section', { class: 'plate' }, h('div', { class: 'none' }, !at && friends('look'), h('b', {}, 'No saved server yet'), h('p', {}, 'Save the servers of your friends here. You see who is online, and Join takes you straight in.'), button('Add a server', { icon: 'plus', onclick: () => addServer(read) }))))
    }
    const askAll = () => Promise.all(saved.map(async (one, i) => { pings.set(one.address, await call('ping', one.address).catch(() => ({ online: false }))); if (alive) lines[i]?.set() }))
    const read = async () => { saved = await call('servers').catch(() => []); if (alive) { draw(); askAll() } }
    read()
    const clock = setInterval(() => { if (!document.hidden) askAll() }, 32000)
    return { node, add: () => addServer(read), stop: () => { alive = false; clearInterval(clock) } }
}
