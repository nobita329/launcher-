/* The two ways to play, below the big button of the page Play: a world of your own, or a server with others. */
import { h, icon, button, day } from '../dom.js'
import { get, call, go } from '../store.js'
import { attempt, notice, running } from '../parts.js'
import { savedPart } from './servers.js'
import { worldsOf } from './worlds.js'

const MODES = [['single', 'Single player', 'world'], ['multi', 'Multiplayer', 'users']]
const FEW = 5
let last = 'single'
// What was seen last stays, so the worlds are there at once when the page is drawn again
const seen = new Map()

const single = one => {
    let alive = true, all = false
    const node = h('div', { class: 'stack' })
    // The game asks who bought it before it opens a world, as for the big button
    const open = token => { if (!get().account) return go('signin'); attempt('play', one.id, null, token) }
    const draw = () => {
        const found = seen.get(one.id), busy = !!get().job || running(one.id)
        if (!found) return node.replaceChildren(h('p', { class: 'hint' }, 'Looking for worlds'))
        const { worlds, straight } = found
        if (!worlds.length) return node.replaceChildren(h('section', { class: 'plate' }, h('div', { class: 'none' }, h('b', {}, 'No world yet'), h('p', {}, 'Open the game, choose Singleplayer, then Create New World. Afterwards the world is here, and one click opens it.'), button('Open the game', { icon: 'player-play', disabled: busy, onclick: () => open() }))))
        node.replaceChildren(...[
            h('ul', { class: 'units' }, (all ? worlds : worlds.slice(0, FEW)).map(x => h('li', { class: 'unit saved' }, h('span', { class: 'tile' }, icon('world')),
                h('div', { class: 'open' }, h('b', {}, x.name), h('small', {}, [x.version && `Minecraft ${x.version}`, x.hardcore ? 'hardcore' : x.mode, x.played && `played ${day(x.played)}`].filter(Boolean).join('  ·  '))),
                h('span'), button('Play', { icon: 'player-play', disabled: busy, 'aria-label': `Play the world ${x.name}`, onclick: () => open(x.token) })))),
            !all && worlds.length > FEW && h('div', {}, button(`Show all ${worlds.length} worlds`, { kind: 'btn-quiet', onclick: () => { all = true; draw() } })),
            straight === false && h('p', { class: 'hint' }, `Minecraft ${one.version} cannot open a world by itself. Play opens the game, and you choose the world there under Singleplayer.`),
        ].filter(Boolean))
    }
    draw()
    call('worldsOf', one.id).then(found => { seen.set(one.id, found); if (alive) draw() }, error => { if (alive) node.replaceChildren(notice(error)) })
    return { node, stop: () => { alive = false }, action: button('Backups of worlds', { icon: 'archive', kind: 'btn-quiet', onclick: () => worldsOf(one) }) }
}
const multi = one => {
    const saved = savedPart({ at: one.id })
    return { node: saved.node, stop: saved.stop, action: button('Add a server', { icon: 'plus', onclick: saved.add }) }
}

/* `wish` opens one of the two, otherwise it is the one that was open last */
export const modes = (one, wish) => {
    let part = null
    if (MODES.some(([x]) => x === wish)) last = wish
    const place = h('div'), action = h('div', { class: 'row' }), tabs = h('div', { class: 'seg', role: 'tablist', 'aria-label': 'How to play' }, MODES.map(([to, word, sign]) => h('button', { type: 'button', role: 'tab', 'data-key': `mode-${to}`, onclick: () => show(to) }, icon(sign), word)))
    const show = to => {
        part?.stop(); last = to
        part = (to === 'multi' ? multi : single)(one)
        tabs.querySelectorAll('button').forEach((x, i) => x.setAttribute('aria-selected', String(MODES[i][0] === to)))
        action.replaceChildren(part.action); place.replaceChildren(part.node)
    }
    show(last)
    return { stop: () => part.stop(), node: h('section', { 'aria-label': 'Ways to play' }, h('div', { class: 'sec' }, tabs, action), place) }
}
