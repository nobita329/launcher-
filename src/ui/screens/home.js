import { h, icon, button, iconButton, size } from '../dom.js'
import { get, go, onProgress } from '../store.js'
import { friends, valley, tile, stateOf, versionOf, playButton, running, blocks, PHASES, attempt, problemPlace } from '../parts.js'
import { units } from './instances.js'
import { newInstance } from './new.js'

export default ({ instance: wanted }) => {
    const { instances, job, settings } = get()
    const one = instances.find(x => x.id === (job?.instance ?? wanted ?? settings.current)) ?? instances[0]
    const problem = problemPlace()
    const stops = [problem.stop]
    const stage = h('div', { class: 'stage' }, valley())
    if (!one) return { stop: problem.stop, node: h('div', { class: 'home' }, stage, h('div', { class: 'in' },
        h('section', { class: 'hero' }, friends('wave'), h('div', { class: 'hero-unit' }, h('div', { class: 'none' }, h('b', {}, 'Make your first instance'),
            h('p', {}, 'An instance is one Minecraft version with its own worlds, settings and mods.'), button('New instance', { icon: 'plus', kind: 'btn-main', onclick: newInstance }))))) ) }

    let below = null
    if (job) {
        const bar = blocks(), left = h('b'), right = h('span')
        const set = now => {
            if (!now) return
            bar.set(now)
            left.textContent = PHASES[now.phase]
            right.textContent = now.total ? `${size(now.done)} of ${size(now.total)}${now.speed ? `, ${size(now.speed)} per second` : ''}` : 'One moment'
        }
        set(job)
        stops.push(onProgress(set))
        below = h('div', { class: 'work' }, left, right, bar)
    }
    const others = instances.filter(x => x.id !== one.id)
    const choose = event => {
        document.querySelector('.menu')?.remove()
        const at = event.currentTarget.getBoundingClientRect()
        const close = e => { if (e?.type === 'keydown' && e.key !== 'Escape') return; if (e?.type === 'pointerdown' && menu.contains(e.target)) return; menu.remove(); document.removeEventListener('pointerdown', close, true); document.removeEventListener('keydown', close, true); from.focus() }
        const from = event.currentTarget
        const menu = h('div', { class: 'menu', role: 'menu', style: { right: `${innerWidth - at.right}px`, bottom: `${innerHeight - at.top + 8}px` } },
            instances.map(x => h('button', { type: 'button', role: 'menuitemradio', 'aria-checked': String(x.id === one.id), onclick: () => { close(); attempt('settings', { current: x.id }); go('home', { instance: x.id }) } },
                tile(x.id, 72), h('span', {}, h('b', {}, x.name), h('small', {}, versionOf(x))), x.id === one.id && icon('check'))))
        document.body.append(menu)
        menu.querySelector('[aria-checked=true]')?.focus()
        setTimeout(() => { document.addEventListener('pointerdown', close, true); document.addEventListener('keydown', close, true) })
    }
    return {
        stop: () => stops.forEach(run => run()),
        node: h('div', { class: 'home' }, stage, h('div', { class: 'in' },
            h('section', { class: 'hero', 'aria-label': 'Play' }, friends(job ? 'look' : running(one.id) ? 'five' : 'wait'),
                h('div', { class: 'hero-unit' },
                    h('div', { class: 'hero-in' }, tile(one.id, 192),
                        h('div', { style: { 'min-width': 0 } }, h('h1', { title: one.name }, one.name), h('p', {}, versionOf(one)), stateOf(one)),
                        h('div', { class: 'go' }, job ? button('Cancel', { kind: 'btn-big', onclick: () => attempt('cancel') }) : playButton(one, true),
                            instances.length > 1 && !job && iconButton('Choose another instance', 'chevron-down', { onclick: choose, 'aria-haspopup': 'menu' }))),
                    below)),
            h('div', { style: { 'margin-top': '1rem' } }, problem),
            h('div', { class: 'sec' }, h('h2', {}, others.length ? 'Your other instances' : 'More instances'), button('New instance', { icon: 'plus', onclick: newInstance })),
            others.length ? units(others.slice(0, 4)) : h('p', { class: 'hint' }, 'Add another one for a second version, or for a set of mods that should stay apart from this one.'))),
    }
}
