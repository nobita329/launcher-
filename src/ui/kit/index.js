/* The tab "Add-ons" of a server on this computer: all of them from A to Z, and the page of the one that was chosen. */
import { h, icon, button } from '../dom.js'
import { go } from '../store.js'
import { find } from '../local.js'
import { fitting, HOSTED } from './list.js'
import config from './config.js'
import crash from './crash.js'
import lag from './lag.js'
import map from './map.js'
import player from './player.js'
import { activity, dns, packs, rules, software, start } from './small.js'

const PAGES = { activity, config, crash, dns, lag, map, packs, player, rules, software, start }
export const openAddon = (id, x) => x.page ? go(...x.page) : go('host', { id, tab: x.tab ?? 'kit', ...x.id && { part: x.id } })

let words = ''
export const kitPart = (id, route) => {
    const one = find(id), all = fitting(one), at = route.part === 'player' ? { name: route.who, player: true } : all.find(x => x.id && x.id === route.part)
    if (at) {
        const page = PAGES[route.part](id, route)
        return { ...page, node: h('div', {}, h('div', { class: 'kit-top' }, h('button', { type: 'button', class: 'back', onclick: () => go('host', { id, tab: at.player ? 'players' : 'kit' }) }, icon('chevron-left'), at.player ? 'Players' : 'Add-ons'), h('h2', {}, at.name), at.text && h('p', { class: 'hint' }, at.text)), page.node) }
    }
    const grid = h('div', { class: 'kits' }), search = h('input', { class: 'input', type: 'search', value: words, placeholder: `Search ${all.length} add-ons`, 'aria-label': 'Search add-ons', spellcheck: 'false', oninput: () => { words = search.value; draw() } })
    const draw = () => { const some = all.filter(x => `${x.name} ${x.text}`.toLowerCase().includes(words.trim().toLowerCase())); grid.replaceChildren(...some.length ? some.map(x => h('button', { type: 'button', class: 'kit', 'data-key': `kit-${x.name}`, onclick: () => openAddon(id, x) }, icon(x.sign), h('span', {}, h('b', {}, x.name), h('small', {}, x.text)))) : [h('p', { class: 'hint' }, 'No add-on with these words.')]) }
    draw()
    return { node: h('div', { class: 'stack' }, h('div', { class: 'tools flat' }, h('div', { class: 'search' }, icon('search'), search)), grid,
        h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'Only for servers at Radhey Host')), h('div', { class: 'hosted' }, HOSTED.map(([name, sign, text]) => h('div', {}, icon(sign), h('span', {}, h('b', {}, name), h('small', {}, text))))), h('footer', {}, button('My servers there', { icon: 'cloud', onclick: () => go('hosting', { tab: 'mine' }) }), button('See the plans', { icon: 'shopping-cart', onclick: () => go('hosting', { tab: 'plans' }) })))) }
}
