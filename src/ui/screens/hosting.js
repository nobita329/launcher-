/* Hosting: servers on this computer for free, servers at Radhey Host that never sleep, and the ones of friends. Every number
   here was counted or measured; what the launcher does not know it does not show. */
import { h, icon, button, iconButton, day, size } from '../dom.js'
import { get, call, go, servers, onServers } from '../store.js'
import { ask, attempt, friends, notice, problemPlace, tile, toast } from '../parts.js'
import { gb, isOn, localRow } from '../local.js'
import { cloudNumbers, cloudPart, savedPart } from './servers.js'

const TABS = [['overview', 'Overview'], ['mine', 'My servers'], ['friends', 'Friends'], ['backups', 'Backups'], ['settings', 'Settings']]
const create = () => go('create', { fresh: true })

/* The servers on this computer as rows. A row stays the same element while its numbers move */
const localList = ({ fits = () => true, most = 100, none } = {}) => {
    const node = h('ul', { class: 'servers' }), rows = new Map()
    let order = '-'
    const set = () => {
        const some = servers().servers.filter(fits).slice(0, most), next = some.map(x => x.id).join()
        for (const one of some) { if (!rows.has(one.id)) rows.set(one.id, localRow(one.id)); else rows.get(one.id).set() }
        if (next === order) return
        order = next
        node.replaceChildren(...some.length ? some.map(x => rows.get(x.id).node) : none ? [h('li', {}, none())] : [])
        node.hidden = !some.length && !none
    }
    set()
    return { node, set, filter: run => { fits = run; order = '-'; set() } }
}
const empty = () => h('section', { class: 'plate' }, h('div', { class: 'none' }, friends('wave'), h('b', {}, 'No server on this PC yet'), h('p', {}, 'Make one in a minute. It is free, and your friends in the same network can join at once.'), button('Create server', { icon: 'plus', kind: 'btn-main', onclick: create })))

const PARTS = {
    overview: () => {
        const tally = h('dl', { class: 'tally' }), running = localList({ fits: x => isOn(x) || x.star || x.state === 'crashed' || x.state === 'installing', most: 4 }), more = h('div', { class: 'sec' }, h('h2', {}, 'Running and favourites'), button('All my servers', { onclick: () => go('hosting', { tab: 'mine' }) }))
        const count = (word, n, text) => h('div', {}, h('dt', {}, word), h('dd', {}, String(n)), h('small', {}, text))
        const set = () => {
            const own = servers().servers, on = own.filter(x => x.state === 'running'), cloud = cloudNumbers(), players = on.reduce((sum, x) => sum + x.players.length, 0)
            tally.replaceChildren(count('Servers', own.length + (cloud?.all ?? 0), cloud ? `${own.length} on this PC, ${cloud.all} at Radhey Host` : 'on this PC'), count('Online', on.length + (cloud?.on ?? 0), `${own.length + (cloud?.all ?? 0) - on.length - (cloud?.on ?? 0)} offline`), count('Players', players, 'on the servers of this PC'), count('Free memory', gb(Math.floor(servers().free / 512) * 512), `of ${gb(Math.round(servers().advice.total / 1024) * 1024)} in this PC`))
            running.set(); more.hidden = running.node.hidden
        }
        const cloud = cloudPart({ changed: () => set(), quiet: true }), price = h('p', { class: 'price', hidden: true })
        call('plans').then(lines => { const first = lines?.[0]?.plans[0]; if (first) { price.replaceChildren('from ', h('b', {}, first.price), first.period, first.memory && `, ${first.memory} GB memory`); price.hidden = false } }).catch(() => {})
        set()
        const { advice } = servers()
        return { set, stop: cloud.stop, node: h('div', { class: 'stack' }, tally,
            h('div', { class: 'offers' },
                h('section', { class: 'plate offer-card' }, h('div', { class: 'body' }, h('div', { class: 'row' }, icon('device-desktop'), h('h2', {}, 'Host on my PC')), h('p', { class: 'price' }, h('b', {}, 'Free')), h('ul', { class: 'points' }, ['Paper, Fabric, NeoForge, Forge and more, with plugins, mods and modpacks', 'Your single player worlds, as a copy', `This PC can give a server about ${gb(advice.good)} of memory`].map(x => h('li', {}, icon('check'), x)), h('li', { class: 'but' }, icon('info-circle'), 'Online only while this PC is on. Friends outside your home need a port opened in your router.'))), h('footer', {}, button('Create free server', { icon: 'plus', kind: 'btn-main', onclick: create }))),
                h('section', { class: 'plate offer-card' }, h('div', { class: 'body' }, h('div', { class: 'row' }, icon('cloud'), h('h2', {}, '24/7 cloud hosting')), price, h('ul', { class: 'points' }, ['Online day and night, also when your PC is off', 'One address for everybody, without touching your router', 'Panel and billing are part of this launcher'].map(x => h('li', {}, icon('check'), x)))), h('footer', {}, button('Explore hosting plans', { icon: 'shopping-cart', onclick: () => go('hosting', { tab: 'plans' }) })))),
            more, running.node) }
    },
    mine: () => {
        const filters = [['all', 'All'], ['pc', 'This PC'], ['cloud', 'Radhey Host'], ['on', 'Online'], ['off', 'Offline'], ['star', 'Favourites']]
        let now = 'all'
        const local = localList({ none: empty }), cloud = cloudPart(), under = h('div', { class: 'sec' }, h('h2', {}, 'At Radhey Host'), button('Order a server', { icon: 'shopping-cart', onclick: () => go('hosting', { tab: 'plans' }) }))
        const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Filter' }, filters.map(([to, word]) => h('button', { type: 'button', 'aria-pressed': String(to === now), 'data-key': `filter-${to}`, onclick: event => {
            now = to; seg.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === event.currentTarget)))
            local.filter(x => to === 'on' ? x.state === 'running' : to === 'off' ? !isOn(x) : to === 'star' ? x.star : true); cloud.filter(state => to === 'on' ? state === 'running' : to === 'off' ? state === 'offline' : true)
            local.node.hidden = to === 'cloud'; under.hidden = cloud.node.hidden = to === 'pc' || to === 'star'
        } }, word)))
        return { set: () => { local.set(); if (now === 'cloud') local.node.hidden = true }, stop: cloud.stop, node: h('div', {}, h('div', { class: 'tools' }, seg), local.node, under, cloud.node) }
    },
    friends: () => {
        const saved = savedPart()
        return { stop: saved.stop, node: h('div', { class: 'stack' }, h('div', { class: 'tools' }, button('Add a server', { icon: 'plus', kind: 'btn-main', onclick: saved.add }), button('Add a pack from a friend', { icon: 'file-import', disabled: !!get().job, title: 'A file that ends in .mrpack', onclick: async () => { const made = await attempt('bringPack'); if (made?.id) { toast('The pack is ready'); go('home', { instance: made.id }) } } })), saved.node, h('p', { class: 'hint' }, 'If the server of a friend has mods, ask for its pack: in this launcher it is one click under "Pack for friends". It brings the right version and all mods.')) }
    },
    plans: () => {
        const node = h('div', { class: 'stack' }, h('div', { class: 'none' }, icon('refresh', 'spin'), h('p', {}, 'Asking radheyhost.in for the plans')))
        let alive = true
        const draw = async () => {
            try {
                const lines = await call('plans')
                if (!alive) return
                if (!lines.length) return node.replaceChildren(notice({ title: 'The plans cannot be read right now', text: 'The website shows them all.' }, { kind: 'warn', action: button('Open the website', { onclick: () => go('billing', { way: '/minecraft' }) }) }))
                node.replaceChildren(...lines.map(x => h('section', {}, h('div', { class: 'sec' }, h('h2', {}, x.name, x.processor && h('small', {}, ` ${x.processor}`))), h('div', { class: 'plans' }, x.plans.map(y => h('button', { type: 'button', class: 'plan', onclick: () => go('billing', { way: y.way }) }, h('b', {}, y.name), y.memory && h('span', {}, `${y.memory} GB memory`), h('small', {}, y.text), h('span', { class: 'cost' }, h('b', {}, y.price), y.period)))))), h('p', { class: 'hint' }, 'Prices come from radheyhost.in at this moment. You choose the period, see the full amount and pay on the page of Radhey Host.'))
            } catch (error) { if (alive) node.replaceChildren(notice(error, { action: button('Try again', { icon: 'refresh', onclick: draw }) })) }
        }
        draw()
        return { stop: () => { alive = false }, node }
    },
    backups: () => {
        const node = h('div', { class: 'stack' })
        let alive = true
        const WHY = { manual: 'By hand', auto: 'By schedule', before: 'Before a change' }
        const read = async () => {
            const all = (await Promise.all(servers().servers.map(async one => (await call('host:backups', one.id).catch(() => [])).map(x => ({ ...x, one }))))).flat().sort((a, b) => b.time - a.time)
            if (!alive) return
            node.replaceChildren(all.length ? h('section', { class: 'plate' }, all.map(x => h('div', { class: 'list-row' }, icon('archive'), h('span', { class: 'grow' }, x.one.name, h('small', {}, `${day(x.time)}, ${new Date(x.time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}  ·  ${WHY[x.why]}  ·  ${size(x.size)}`)), button('Open', { 'aria-label': `Backups of ${x.one.name}`, onclick: () => go('host', { id: x.one.id, tab: 'backups' }) }))))
                : h('section', { class: 'plate' }, h('div', { class: 'none' }, icon('archive'), h('b', {}, 'No backup yet'), h('p', {}, servers().servers.length ? 'Open a server and choose Backups, or let its schedule make one every day.' : 'Backups of your servers on this PC appear here.'))))
        }
        read()
        return { stop: () => { alive = false }, node }
    },
    settings: () => {
        const { settings, app } = get(), windows = app.platform === 'win32'
        const set = async patch => { if (await attempt('settings', patch)) toast('Saved') }
        return { node: h('div', { class: 'two' }, h('div', { class: 'stack' },
            h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'When I close the launcher while a server runs')), h('div', { class: 'body' }, h('div', { class: 'choices one' }, [['ask', 'Ask me', 'Every time.'], ['keep', 'Keep the server running', `The launcher moves next to the clock. The server ends when you quit there or switch off the PC.`], ['stop', 'Stop the server', 'The world is saved first.']].map(([to, word, text]) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'behind', value: to, checked: settings.behind === to, onchange: () => set({ behind: to }) }), h('span', {}, h('b', {}, word), h('small', {}, text))))))),
            h('section', { class: 'plate' }, h('header', {}, h('h2', {}, windows ? 'When Windows starts' : 'When this computer starts')), h('div', { class: 'body' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: settings.awake, onchange: event => set({ awake: event.target.checked }) }), 'Start the launcher in the background'), h('p', { class: 'hint' }, 'Servers with "Start with the launcher" in their settings are up again by themselves then.')))),
        h('div', { class: 'stack' }, h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'This PC')), h('dl', { class: 'facts' }, h('div', {}, h('dt', {}, 'Memory'), h('dd', {}, gb(Math.round(servers().advice.total / 1024) * 1024))), h('div', {}, h('dt', {}, 'Most for one server'), h('dd', {}, gb(servers().advice.most))), h('div', {}, h('dt', {}, 'Processor cores'), h('dd', {}, String(servers().cores))), h('div', {}, h('dt', {}, 'Address at home'), h('dd', {}, servers().lan ?? 'No network'))), h('div', { class: 'body' }, h('span', { class: 'path' }, `${app.folder}${windows ? '\\' : '/'}servers`), h('p', { class: 'hint' }, windows ? 'Windows asks once whether Java may use the network. Allow private networks, or friends at home cannot join. The launcher never changes the firewall or your router.' : 'The launcher never changes the firewall or your router.'))))) }
    },
}

export default ({ tab = 'overview' }) => {
    const problem = problemPlace(), part = PARTS[tab](), off = onServers(() => part.set?.())
    return { same: () => part.set?.(), stop: () => { off(); part.stop?.(); problem.stop() }, node: h('div', { class: 'in' },
        h('header', { class: 'top' }, h('div', {}, h('h1', {}, tab === 'plans' ? 'Hosting plans' : 'Hosting'), h('p', {}, tab === 'plans' ? 'Minecraft servers at Radhey Host, online day and night.' : 'Servers on this PC, at Radhey Host, and the ones of your friends.')), button('Create server', { icon: 'plus', kind: 'btn-main', onclick: create })),
        h('div', { class: 'seg tabs', role: 'tablist', 'aria-label': 'Hosting' }, [...TABS.slice(0, 2), ['plans', 'Cloud plans'], ...TABS.slice(2)].map(([to, word]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(to === tab), 'data-key': `tab-${to}`, onclick: () => go('hosting', { tab: to }) }, word))),
        problem, part.node) }
}
