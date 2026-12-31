/* Modpacks: one click makes an instance with everything in it. */
import { h, icon, button, number } from '../dom.js'
import { get, call, go } from '../store.js'
import { attempt, notice, problemPlace, toast } from '../parts.js'

let kept = ''
export default () => {
    const problem = problemPlace()
    let alive = true, asked = 0, timer
    const list = h('section', { class: 'plate' })
    const search = h('input', { class: 'input', type: 'search', placeholder: 'Search on Modrinth', value: kept, 'aria-label': 'Search modpacks', 'data-key': 'packs-search', spellcheck: 'false' })
    const picture = address => h('span', { class: 'tile' }, address ? h('img', { src: address, alt: '', loading: 'lazy', onerror: event => event.target.replaceWith(icon('package')) }) : icon('package'))
    const find = async (from = 0) => {
        const turn = ++asked
        if (!from) list.replaceChildren(h('div', { class: 'none' }, icon('refresh', 'spin'), h('p', {}, 'Searching on Modrinth')))
        let answer
        try { answer = await call('findPacks', search.value.trim(), from) } catch (error) { if (alive && turn === asked) list.replaceChildren(h('div', { class: 'body' }, notice(error, { action: button('Try again', { icon: 'refresh', onclick: () => find() }) }))); return }
        if (!alive || turn !== asked) return
        const rows = answer.packs.map(x => h('article', { class: 'mod' }, picture(x.icon),
            h('div', {}, h('b', {}, x.title, h('small', {}, ` by ${x.author}`)), h('p', {}, x.text), h('p', {}, `${number(x.downloads)} downloads${x.versions ? `, up to Minecraft ${x.versions}` : ''}`)),
            button('Install', { icon: 'download', disabled: !!get().job, 'aria-label': `Install ${x.title}`, onclick: async () => { const made = await attempt('addPack', x.id); if (made) { toast(`${x.title} is ready`); go('home', { instance: made.id }) } } })))
        list.querySelector('.more')?.remove()
        if (!from) list.replaceChildren()
        list.append(...rows)
        if (!from && !rows.length) list.append(h('div', { class: 'none' }, h('b', {}, 'Nothing found'), h('p', {}, 'Modrinth has no modpack for Fabric with these words.')))
        const next = from + answer.packs.length
        if (rows.length && next < answer.total) list.append(h('div', { class: 'more' }, button('Show more', { onclick: event => { event.currentTarget.disabled = true; find(next) } })))
    }
    search.addEventListener('input', () => { kept = search.value; clearTimeout(timer); timer = setTimeout(() => alive && find(), 350) })
    find()
    return { stop: () => { alive = false; problem.stop() }, node: h('div', { class: 'in' },
        h('header', { class: 'top' }, h('div', {}, h('h1', {}, 'Modpacks'), h('p', {}, 'Each one becomes an instance of its own, with its mods and settings.')), button('Add a file', { icon: 'file-import', disabled: !!get().job, title: 'A modpack you have as a file that ends in .mrpack', onclick: async () => { const made = await attempt('bringPack'); if (made?.id) { toast('The modpack is ready'); go('home', { instance: made.id }) } } })),
        problem, h('div', { class: 'tools' }, h('div', { class: 'search' }, icon('search'), search)), list) }
}
