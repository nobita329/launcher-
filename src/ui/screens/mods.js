import { h, icon, button, number, size } from '../dom.js'
import { get, call, go } from '../store.js'
import { attempt, friends, notice, toast, problemPlace, running } from '../parts.js'

const picture = address => h('span', { class: 'tile' }, address ? h('img', { src: address, alt: '', loading: 'lazy', onerror: event => event.target.replaceWith(icon('puzzle')) }) : icon('puzzle'))
let kept = { tab: 'installed', words: '' }

export default ({ id }) => {
    const { instances, settings, job } = get()
    const one = instances.find(x => x.id === (id ?? settings.current)) ?? instances[0]
    const problem = problemPlace()
    const head = h('header', { class: 'top' }, h('div', {}, h('h1', {}, 'Mods'), h('p', {}, 'From Modrinth, with everything a mod needs to run.')))
    const page = (...inside) => ({ stop: () => { alive = false; problem.stop() }, node: h('div', { class: 'in' }, head, problem, ...inside) })
    let alive = true
    if (!one) return page(h('section', { class: 'plate' }, h('div', { class: 'none' }, friends('wave'), h('b', {}, 'First an instance'), h('p', {}, 'Mods belong to an instance. Make one with Fabric.'), button('Go to instances', { onclick: () => go('instances') }))))

    const pick = h('select', { class: 'input', 'aria-label': 'Instance', 'data-key': 'mods-instance', onchange: () => go('mods', { id: pick.value }) }, instances.map(x => h('option', { value: x.id, selected: x.id === one.id }, `${x.name}, ${x.version}`)))
    if (!one.loader) return page(h('div', { class: 'tools' }, pick), h('section', { class: 'plate' }, h('div', { class: 'none' }, friends('look'), h('b', {}, `${one.name} has no mod loader`),
        h('p', {}, 'Mods need Fabric. Switch it on in the settings of this instance, or make a new instance with it.'), button('Settings of this instance', { kind: 'btn-main', onclick: () => go('instance', { id: one.id }) }))))

    const busy = !!job || running(one.id)
    const list = h('section', { class: 'plate' })
    const amount = h('span', { class: 'count' }, '0')
    const search = h('input', { class: 'input', type: 'search', placeholder: kept.tab === 'find' ? 'Search on Modrinth' : 'Search in installed mods', value: kept.words, 'aria-label': 'Search mods', 'data-key': 'mods-search', spellcheck: 'false' })
    let installed = []
    const wait = text => list.replaceChildren(h('div', { class: 'none' }, icon('refresh', 'spin'), h('p', {}, text)))
    const own = async () => {
        const answer = await attempt('mods', one.id)
        if (answer) installed = answer
        amount.textContent = installed.length
        return !!answer
    }
    const drawOwn = () => {
        const words = search.value.trim().toLowerCase()
        const some = installed.filter(x => (x.title ?? x.file).toLowerCase().includes(words))
        list.replaceChildren(...some.length ? some.map(x => h('article', { class: `mod${x.on ? '' : ' is-off'}` }, picture(x.icon),
            h('div', {}, h('b', {}, x.title ?? x.file, x.version && h('small', {}, ` ${x.version}`)), h('p', {}, x.text ?? `${x.file}, ${size(x.size)}`)),
            h('div', { class: 'row' }, h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(x.on), 'aria-label': `${x.title ?? x.file} on`, disabled: running(one.id), onclick: async event => { const now = event.currentTarget.getAttribute('aria-checked') !== 'true'; event.currentTarget.setAttribute('aria-checked', String(now)); if (await attempt('switchMod', one.id, x.file, now) === undefined || await own()) drawOwn() } }),
                h('button', { type: 'button', class: 'x', 'aria-label': `Remove ${x.title ?? x.file}`, title: 'Remove', disabled: running(one.id), onclick: async () => { if (await attempt('removeMod', one.id, x.file)) toast(`${x.title ?? x.file} removed`); await own(); drawOwn() } }, icon('trash')))))
            : [h('div', { class: 'none' }, !words && friends('look'), h('b', {}, words ? 'No mod with this name' : 'No mods yet'), h('p', {}, words ? 'Try another word.' : `Find mods for Minecraft ${one.version} and add them with one click.`), !words && button('Find mods', { icon: 'search', kind: 'btn-main', onclick: () => tab('find') }))])
    }
    let asked = 0
    const find = async (from = 0) => {
        const turn = ++asked
        if (!from) wait('Searching on Modrinth')
        let answer
        try { answer = await call('findMods', one.id, search.value.trim(), from) } catch (error) { if (alive && turn === asked) list.replaceChildren(h('div', { class: 'body' }, notice(error), h('div', {}, button('Try again', { icon: 'refresh', onclick: () => find() })))); return }
        if (!alive || turn !== asked) return
        const has = new Set(installed.map(x => x.project))
        const rows = answer.mods.map(x => h('article', { class: 'mod' }, picture(x.icon),
            h('div', {}, h('b', {}, x.title, h('small', {}, ` by ${x.author}`)), h('p', {}, x.text), h('p', {}, `${number(x.downloads)} downloads`)),
            has.has(x.id) ? h('span', { class: 'state', 'data-state': 'ok' }, 'Installed') : button('Add', { icon: 'plus', disabled: busy, 'aria-label': `Add ${x.title}`, onclick: async event => {
                const from = event.currentTarget
                from.disabled = true; from.lastChild.textContent = 'Adding'
                const added = await attempt('addMod', one.id, x.id)
                if (added) { toast(added.length > 1 ? `${x.title} added, with ${added.length - 1} more it needs` : `${x.title} added`); if (alive) { await own(); from.replaceWith(h('span', { class: 'state', 'data-state': 'ok' }, 'Installed')) } }
                else if (from.isConnected) { from.disabled = false; from.lastChild.textContent = 'Add' }
            } })))
        list.querySelector('.more')?.remove()
        if (!from) list.replaceChildren()
        list.append(...rows)
        if (!from && !rows.length) list.append(h('div', { class: 'none' }, h('b', {}, 'Nothing found'), h('p', {}, `Modrinth has no Fabric mod for Minecraft ${one.version} with these words.`)))
        const next = from + answer.mods.length
        if (rows.length && next < answer.total) list.append(h('div', { class: 'more' }, button('Show more', { onclick: event => { event.currentTarget.disabled = true; find(next) } })))
    }
    const show = () => kept.tab === 'find' ? find() : drawOwn()
    const tabs = [['installed', 'Installed', amount], ['find', 'Find mods']].map(([to, word, extra]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(kept.tab === to), 'data-key': `tab-${to}`, onclick: () => tab(to) }, word, extra))
    const tab = to => { kept = { tab: to, words: '' }; search.value = ''; search.placeholder = to === 'find' ? 'Search on Modrinth' : 'Search in installed mods'; tabs.forEach((x, i) => x.setAttribute('aria-selected', String(i === (to === 'find' ? 1 : 0)))); show() }
    let timer
    search.addEventListener('input', () => { kept.words = search.value; clearTimeout(timer); timer = setTimeout(() => alive && show(), kept.tab === 'find' ? 350 : 0) })
    wait('Reading the folder')
    own().then(() => alive && show())
    return page(h('div', { class: 'tools' }, h('div', { class: 'seg', role: 'tablist', 'aria-label': 'Mods' }, tabs), h('div', { class: 'search' }, icon('search'), search), pick),
        running(one.id) && h('p', { class: 'hint', style: { 'margin-bottom': '.75rem' } }, 'The game is running. Stop it to change its mods.'), list)
}
