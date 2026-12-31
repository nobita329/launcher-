/* One server at Radhey Host: its load and buttons, how long it is paid, and every page and add-on of the panel for it. They open
   inside the launcher, already signed in, so nothing has to be built twice and what the panel can do it can do here. */
import { h, icon, button, day } from '../dom.js'
import { call, go } from '../store.js'
import { notice, problemPlace, state } from '../parts.js'
import { cloudPages, missingKeys } from '../kit/list.js'
import { names } from '../kit/small.js'
import { cloudRow, known, lookAt, refreshCloud } from './servers.js'
import { plate, waiting } from '../plates.js'

/* { word, kind } about the time that is paid, or null when the panel says nothing */
export const paid = ({ timer }, now = Date.now()) => {
    if (!timer) return null
    const days = Math.ceil((timer.ends - now) / 864e5)
    return timer.held || days <= 0 ? { kind: 'bad', word: 'Time is over', text: timer.gone ? `It is deleted on ${day(timer.gone)}.` : 'Renew it to go on.' } : { kind: days <= timer.soon ? 'wait' : 'ok', word: days === 1 ? 'One day left' : `${days} days left`, text: `Paid until ${day(timer.ends)}.` }
}
export default ({ id }) => {
    const problem = problemPlace(), place = h('div', { class: 'stack' })
    let alive = true, row = null, words = ''
    const draw = () => {
        const one = known().find(x => x.id === id)
        if (!one) return place.replaceChildren(notice({ title: 'This server is not in your panel', text: 'Sign in to the panel, or look whether it was deleted.' }, { kind: 'warn', action: button('My servers', { onclick: () => go('hosting', { tab: 'mine' }) }) }))
        row = cloudRow(one, true)
        const time = paid(one), groups = cloudPages(one), off = missingKeys(one), grid = h('div', { class: 'stack' }), at = one.address && /^(.+?)(?::(\d+))?$/.exec(one.address), search = h('input', { class: 'input', type: 'search', placeholder: 'Search pages and add-ons', 'aria-label': 'Search pages and add-ons', value: words, spellcheck: 'false', oninput: () => { words = search.value; tiles() } })
        const tiles = () => grid.replaceChildren(...groups.map(([title, all]) => [title, all.filter(x => x.name.toLowerCase().includes(words.trim().toLowerCase()))]).filter(([, all]) => all.length).map(([title, all]) => h('section', {}, h('div', { class: 'sec' }, h('h2', {}, title)), h('div', { class: 'kits' }, all.map(x => h('button', { type: 'button', class: 'kit slim', 'data-key': `cloud-${x.name}`, onclick: () => go('panel', { way: x.way }) }, icon(x.sign), h('span', {}, h('b', {}, x.name))))))))
        tiles()
        place.replaceChildren(...[h('ul', { class: 'servers' }, row.node),
            time && h('section', { class: 'plate' }, h('div', { class: 'list-row' }, icon('calendar-event'), h('span', { class: 'grow' }, 'Server Expiry', h('small', {}, [time.text, one.timer.contact].filter(Boolean).join(' '))), state(time.kind, time.word), one.owner !== false && button('Renew', { icon: 'receipt', kind: time.kind === 'ok' ? '' : 'btn-main', onclick: () => go('billing', { way: '/services' }) }))),
            h('div', { class: 'tools flat' }, h('div', { class: 'search' }, icon('search'), search)), grid,
            (one.minecraft || one.game) && off.length > 0 && h('p', { class: 'hint' }, `Not switched on for this server in the panel: ${off.join(', ')}.`),
            at && names({ host: at[1], port: Number(at[2] ?? 25565) }),
            one.far && plate('A copy on this PC', h('div', { class: 'body' }, h('p', {}, 'Worlds, plugins and settings come to this PC over SFTP, for example to try something out. The server at Radhey Host stays as it is.')), h('footer', {}, button('Copy it to this PC', { icon: 'download', onclick: async () => { const user = (await call('panelAccount').catch(() => null))?.user; go('import', { address: `sftp://${one.far.host}:${one.far.port}`, user: user ? `${user}.${id}` : '' }) } }))),
        ].filter(Boolean))
        lookAt(one).then(() => alive && row.set())
    }
    if (known().some(x => x.id === id)) draw(); else { place.append(waiting('Asking the panel')); refreshCloud().then(() => alive && draw()) }
    const timer = setInterval(() => { const one = known().find(x => x.id === id); if (one && !document.hidden) lookAt(one).then(() => alive && row?.set()) }, 6000)
    return { same: () => {}, stop: () => { alive = false; clearInterval(timer); problem.stop() }, node: h('div', { class: 'in' }, h('button', { type: 'button', class: 'back', onclick: () => go('hosting', { tab: 'mine' }) }, icon('chevron-left'), 'My servers'), problem, place) }
}
