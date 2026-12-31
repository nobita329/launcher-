import { h, button } from '../dom.js'
import { get, call, go, where } from '../store.js'
import { friends, problemPlace, running } from '../parts.js'
import { attempt } from '../parts.js'
import { GAME_SETS } from '../sets.js'
import { shelf } from '../shelf.js'

const kept = { tab: 'installed', words: '' }

export default ({ id, words, sets }) => {
    if (sets) { Object.assign(kept, { tab: 'sets', words: '' }); delete where().sets }
    // The Crash Doctor sends somebody here to look for one mod
    if (words) { Object.assign(kept, { tab: 'find', words }); delete where().words }
    const { instances, settings } = get()
    const one = instances.find(x => x.id === (id ?? settings.current)) ?? instances[0]
    const problem = problemPlace()
    const head = h('header', { class: 'top' }, h('div', {}, h('h1', {}, 'Mods'), h('p', {}, 'From Modrinth, with everything a mod needs to run.')))
    const page = (stop, ...inside) => ({ stop: () => { stop?.(); problem.stop() }, node: h('div', { class: 'in' }, head, problem, ...inside) })
    if (!one) return page(null, h('section', { class: 'plate' }, h('div', { class: 'none' }, friends('wave'), h('b', {}, 'First an instance'), h('p', {}, 'Mods belong to an instance. Make one with Fabric.'), button('Go to instances', { onclick: () => go('instances') }))))

    const pick = h('select', { class: 'input', 'aria-label': 'Instance', 'data-key': 'mods-instance', onchange: () => go('mods', { id: pick.value }) }, instances.map(x => h('option', { value: x.id, selected: x.id === one.id }, `${x.name}, ${x.version}`)))
    if (!one.loader) return page(null, h('div', { class: 'tools' }, pick), h('section', { class: 'plate' }, h('div', { class: 'none' }, friends('look'), h('b', {}, `${one.name} has no mod loader`),
        h('p', {}, 'Mods need Fabric. Switch it on in the settings of this instance, or make a new instance with it.'), button('Settings of this instance', { kind: 'btn-main', onclick: () => go('instance', { id: one.id }) }))))

    const own = shelf({ kept, locked: () => running(one.id), about: `Minecraft ${one.version}`, extra: pick, none: `Modrinth has no Fabric mod for Minecraft ${one.version} with these words.`, news: ['modNews', one.id], sets: GAME_SETS, addSet: list => attempt('addMods', one.id, list),
        calls: { list: ['mods', one.id], find: (text, from) => call('findMods', one.id, text, from), add: ['addMod', one.id], turn: ['switchMod', one.id], remove: ['removeMod', one.id], bring: ['bringMod', one.id] } })
    return page(own.stop, running(one.id) && h('p', { class: 'hint', style: { 'margin-bottom': '.75rem' } }, 'The game is running. Stop it to change its mods.'), own.node)
}
