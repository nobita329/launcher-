/* What is installed and what Modrinth has: the same shelf for the mods of an instance and the mods or plugins of a server. */
import { h, icon, button, number, size } from './dom.js'
import { call, get } from './store.js'
import { attempt, friends, notice, toast } from './parts.js'

const picture = address => h('span', { class: 'tile' }, address ? h('img', { src: address, alt: '', loading: 'lazy', onerror: event => event.target.replaceWith(icon('puzzle')) }) : icon('puzzle'))
/* The kinds of answers: `calls` is { list, find(words, from), add(project), turn(file, on), remove(file), bring() }. `kept` stays between two visits.
   `sets` are ready-made ones from sets.js, and `addSet` puts all of one in. `locked` says whether files may change right now, `word` is "mod" or "plugin", `about` ends the sentence "Find mods for …".
   `places` are more shops than Modrinth, as [id, name], and `news` is the call that says which files have a newer one */
export const shelf = ({ calls, kept, locked, word = 'mod', about, extra, none, sets, addSet, places, news, file = 'A .jar file you have already' }) => {
    let alive = true, installed = [], asked = 0, timer
    kept.place = places?.some(([x]) => x === kept.place) ? kept.place : 'modrinth'
    let fresh = null
    const shop = () => places?.find(([x]) => x === kept.place)?.[1] ?? 'Modrinth', isHere = (x, project) => kept.place === 'hangar' ? x.hangar === project : kept.place === 'spigot' ? String(x.spigot) === project : x.project === project
    const words = `${word}s`, Words = words[0].toUpperCase() + words.slice(1)
    const list = h('section', { class: 'plate' }), amount = h('span', { class: 'count' }, '0')
    const hint = () => kept.tab === 'find' ? `Search on ${shop()}` : `Search in installed ${words}`
    const search = h('input', { class: 'input', type: 'search', placeholder: hint(), value: kept.words, 'aria-label': `Search ${words}`, 'data-key': `${word}s-search`, spellcheck: 'false' })
    const wait = text => list.replaceChildren(h('div', { class: 'none' }, icon('refresh', 'spin'), h('p', {}, text)))
    const own = async () => {
        const answer = await attempt(...calls.list)
        if (answer) installed = answer
        amount.textContent = installed.length
        return !!answer
    }
    const drawOwn = () => {
        const wanted = search.value.trim().toLowerCase(), closed = locked()
        const some = installed.filter(x => (x.title ?? x.file).toLowerCase().includes(wanted))
        const newer = x => fresh?.find(y => y.file === x.file), update = async (event, all) => { event.currentTarget.disabled = true; let done = 0; for (const x of all) { if (!await attempt(...calls.add, x.project)) break; done++ } await own(); if (done) { const left = await call(...news).catch(() => null); if (left) fresh = left; toast(done === 1 ? `${all[0].title} is up to date` : `${done} are up to date`) } if (alive) drawOwn() }
        list.replaceChildren(...fresh?.length ? [h('div', { class: 'list-row' }, icon('download'), h('span', { class: 'grow' }, fresh.length === 1 ? 'One has a newer version' : `${fresh.length} have a newer version`), button('Update all', { kind: 'btn-main', disabled: closed || !!get().job, onclick: event => update(event, fresh) }))] : [], ...some.length ? some.map(x => h('article', { class: `mod${x.on ? '' : ' is-off'}` }, picture(x.icon),
            h('div', {}, h('b', {}, x.title ?? x.file, x.version && h('small', {}, ` ${x.version}`)), h('p', {}, newer(x) ? `Version ${newer(x).next} is out` : x.text ?? `${x.file}, ${size(x.size)}`)),
            h('div', { class: 'row' }, x.from && h('span', { class: 'badge' }, x.from), newer(x) && button('Update', { icon: 'download', 'aria-label': `Update ${x.title ?? x.file}`, disabled: closed || !!get().job, onclick: event => update(event, [newer(x)]) }), h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(x.on), 'aria-label': `${x.title ?? x.file} on`, disabled: closed, onclick: async event => { const now = event.currentTarget.getAttribute('aria-checked') !== 'true'; event.currentTarget.setAttribute('aria-checked', String(now)); if (await attempt(...calls.turn, x.file, now) === undefined || await own()) drawOwn() } }),
                h('button', { type: 'button', class: 'x', 'aria-label': `Remove ${x.title ?? x.file}`, title: 'Remove', disabled: closed, onclick: async () => { if (await attempt(...calls.remove, x.file)) toast(`${x.title ?? x.file} removed`); await own(); drawOwn() } }, icon('trash')))))
            : [h('div', { class: 'none' }, !wanted && friends('look'), h('b', {}, wanted ? `No ${word} with this name` : `No ${words} yet`), h('p', {}, wanted ? 'Try another word.' : `Find ${words} for ${about} and add them with one click.`), !wanted && h('div', { class: 'row' }, sets && button('One-click sets', { icon: 'bolt', kind: 'btn-main', onclick: () => tab('sets') }), button(`Find ${words}`, { icon: 'search', kind: sets ? '' : 'btn-main', onclick: () => tab('find') })))])
    }
    const find = async (from = 0) => {
        const turn = ++asked
        if (!from) wait(`Searching on ${shop()}`)
        let answer
        try { answer = await calls.find(search.value.trim(), from, ...places ? [kept.place] : []) } catch (error) { if (alive && turn === asked) list.replaceChildren(h('div', { class: 'body' }, notice(error), h('div', {}, button('Try again', { icon: 'refresh', onclick: () => find() })))); return }
        if (!alive || turn !== asked) return
        const closed = locked() || !!get().job
        const rows = answer.mods.map(x => h('article', { class: 'mod' }, picture(x.icon),
            h('div', {}, h('b', {}, x.title, h('small', {}, ` by ${x.author}`)), h('p', {}, x.text), h('p', {}, `${number(x.downloads)} downloads`)),
            installed.some(y => isHere(y, x.id)) ? h('span', { class: 'state', 'data-state': 'ok' }, 'Installed') : button('Add', { icon: 'plus', disabled: closed, 'aria-label': `Add ${x.title}`, onclick: async event => {
                const at = event.currentTarget
                at.disabled = true; at.lastChild.textContent = 'Adding'
                const added = await attempt(...calls.add, x.id, ...places ? [kept.place] : [])
                if (added) { toast(added.length > 1 ? `${x.title} added, with ${added.length - 1} more it needs` : `${x.title} added`); if (alive) { await own(); at.replaceWith(h('span', { class: 'state', 'data-state': 'ok' }, 'Installed')) } }
                else if (at.isConnected) { at.disabled = false; at.lastChild.textContent = 'Add' }
            } })))
        list.querySelector('.more')?.remove()
        if (!from) list.replaceChildren()
        list.append(...rows)
        if (!from && !rows.length) list.append(h('div', { class: 'none' }, h('b', {}, 'Nothing found'), h('p', {}, none)))
        const next = answer.next === undefined ? (rows.length && from + rows.length < answer.total ? from + rows.length : null) : answer.next
        if (next) list.append(h('div', { class: 'more' }, button('Show more', { onclick: event => { event.currentTarget.disabled = true; find(next) } })))
    }
    const drawSets = () => {
        const has = new Set(installed.flatMap(x => [x.slug, x.project])), closed = locked() || !!get().job
        list.replaceChildren(h('div', { class: 'sets' }, sets.map(x => { const there = x.mods.filter(y => has.has(y)).length; return h('article', { class: 'set' }, h('div', { class: 'row' }, icon(x.sign), h('b', {}, x.title)), h('p', {}, x.text), h('small', {}, x.mods.length === 1 ? `One ${word} from Modrinth` : `${x.mods.length} ${words} from Modrinth`),
            there === x.mods.length ? h('span', { class: 'state', 'data-state': 'ok' }, 'Added') : button(there ? 'Add the rest' : 'Add', { icon: 'plus', disabled: closed, 'aria-label': `Add ${x.title}`, onclick: async event => { event.currentTarget.disabled = true; const done = await addSet(x.mods); if (done) { toast(done.left.length ? `${done.added.length} added. Not made for this version yet: ${done.left.join(', ')}` : `${x.title} added`) } if (alive && await own()) drawSets() } })) })))
    }
    const show = () => kept.tab === 'find' ? find() : kept.tab === 'sets' ? drawSets() : drawOwn()
    const ALL = [['installed', 'Installed', amount], ...sets ? [['sets', 'One-click sets']] : [], ['find', `Find ${words}`]]
    const tabs = ALL.map(([to, text, more]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(kept.tab === to), 'data-key': `tab-${to}`, onclick: () => tab(to) }, text, more))
    const tab = to => { Object.assign(kept, { tab: to, words: '' }); search.value = ''; search.placeholder = hint(); tabs.forEach((x, i) => x.setAttribute('aria-selected', String(ALL[i][0] === to))); field(); show() }
    // The sets are few, so there is nothing to search
    const shops = places && h('div', { class: 'seg small shops', role: 'group', 'aria-label': 'Where to search' }, places.map(([to, word_]) => h('button', { type: 'button', 'aria-pressed': String(kept.place === to), onclick: event => { kept.place = to; shops.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === event.currentTarget))); search.placeholder = hint(); find() } }, word_)))
    const look = news && button('Look for updates', { icon: 'refresh', onclick: async () => { look.disabled = true; const found = await attempt(...news); look.disabled = false; if (!found || !alive) return; fresh = found; if (!found.length) toast('Everything from Modrinth is up to date'); drawOwn() } })
    const field = () => { search.parentElement.hidden = kept.tab === 'sets'; if (shops) shops.hidden = kept.tab !== 'find'; if (look) look.hidden = kept.tab !== 'installed' }
    search.addEventListener('input', () => { kept.words = search.value; clearTimeout(timer); timer = setTimeout(() => alive && show(), kept.tab === 'find' ? 350 : 0) })
    wait('Reading the folder')
    own().then(() => alive && show())
    const bring = calls.bring && button('Add a file', { icon: 'file-import', disabled: locked() || !!get().job, title: file, onclick: async () => { const title = await attempt(...calls.bring); if (title) { toast(`${title} added`); if (alive && await own()) tab('installed') } } })
    const node = h('div', {}, h('div', { class: 'tools' }, h('div', { class: 'seg', role: 'tablist', 'aria-label': Words }, tabs), h('div', { class: 'search' }, icon('search'), search), shops, look, bring, extra), list)
    field()
    return { stop: () => { alive = false }, again: () => { if (bring) bring.disabled = locked() || !!get().job; own().then(() => alive && kept.tab !== 'find' && show()) }, node }
}
