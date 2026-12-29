import { h, button, ago } from '../dom.js'
import { get, go } from '../store.js'
import { tile, stateOf, versionOf, playButton, friends, problemPlace } from '../parts.js'
import { newInstance } from './new.js'

export const units = list => h('ul', { class: 'units' }, list.map(one => h('li', { class: 'unit' }, tile(one.id),
    h('button', { type: 'button', class: 'open', 'data-key': `open-${one.id}`, onclick: () => go('instance', { id: one.id }) }, h('b', {}, one.name), h('small', {}, `${versionOf(one)}. ${ago(one.played)}`)),
    stateOf(one), playButton(one))))

export default () => {
    const { instances } = get()
    const problem = problemPlace()
    return { stop: problem.stop, node: h('div', { class: 'in' },
        h('header', { class: 'top' }, h('div', {}, h('h1', {}, 'Instances'), h('p', {}, 'Each one has its own version, worlds, settings and mods.')), button('New instance', { icon: 'plus', kind: 'btn-main', onclick: newInstance })),
        h('div', { class: 'stack' }, problem,
            instances.length ? units(instances) : h('section', { class: 'plate' }, h('div', { class: 'none' }, friends('wave'), h('b', {}, 'No instance yet'), h('p', {}, 'Choose a version of Minecraft and play.'), button('New instance', { icon: 'plus', kind: 'btn-main', onclick: newInstance }))))) }
}
