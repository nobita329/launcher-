/* Skins: a shelf on this computer, and one click to wear one. The change goes to the official Minecraft account. */
import { h, icon, button, iconButton } from '../dom.js'
import { get, call } from '../store.js'
import { ask, attempt, dialog, friends, notice, problemPlace, state, toast } from '../parts.js'

/* The front of a player, drawn from the picture of the skin: head, body, arms and legs with their second layer */
const body = (source, slim, scale = 6) => {
    const canvas = h('canvas', { width: 16 * scale, height: 32 * scale, class: 'doll', 'aria-hidden': 'true' }), picture = new Image()
    picture.addEventListener('load', () => {
        const pen = canvas.getContext('2d'), old = picture.height === 32, arm = slim ? 3 : 4
        pen.imageSmoothingEnabled = false
        const put = (x, y, w, hh, toX, toY, flip) => { pen.save(); if (flip) { pen.translate((toX * 2 + w) * scale, 0); pen.scale(-1, 1) } pen.drawImage(picture, x, y, w, hh, toX * scale, toY * scale, w * scale, hh * scale); pen.restore() }
        put(8, 8, 8, 8, 4, 0); put(20, 20, 8, 12, 4, 8); put(44, 20, arm, 12, 4 - arm, 8); put(4, 20, 4, 12, 4, 20)
        if (old) { put(44, 20, arm, 12, 12, 8, true); put(4, 20, 4, 12, 8, 20, true) } else { put(36, 52, arm, 12, 12, 8); put(20, 52, 4, 12, 8, 20); put(20, 36, 8, 12, 4, 8); put(44, 36, arm, 12, 4 - arm, 8); put(52, 52, arm, 12, 12, 8); put(4, 36, 4, 12, 4, 20); put(4, 52, 4, 12, 8, 20) }
        put(40, 8, 8, 8, 4, 0)
    })
    picture.src = source
    return canvas
}

export default () => {
    const problem = problemPlace(), shelf = h('div', { class: 'skins' }), now = h('section', { class: 'plate' }), { account } = get()
    let alive = true, worn = null
    const show = next => { worn = next; if (alive) drawNow() }
    const drawNow = () => {
        if (!account) return now.replaceChildren(h('div', { class: 'none' }, icon('shirt'), h('b', {}, 'Collect skins here already'), h('p', {}, 'A skin belongs to a Minecraft account. You can put one on after you have signed in to play.')))
        if (!worn) return now.replaceChildren(h('div', { class: 'none' }, icon('refresh', 'spin'), h('p', {}, 'Asking Minecraft')))
        now.replaceChildren(h('header', {}, h('h2', {}, account.name)), h('div', { class: 'body doll-now' }, worn.skin ? body(worn.skin, worn.slim, 9) : icon('shirt')),
            worn.capes.length > 0 && h('div', { class: 'body' }, h('span', { class: 'label' }, 'Cape'), h('div', { class: 'row' }, [{ id: null, name: 'None', on: !worn.capes.some(x => x.on) }, ...worn.capes].map(x => button(x.name, { 'aria-pressed': String(x.on), kind: x.on ? 'btn-main' : '', onclick: async () => { const next = await attempt('wearCape', x.id); if (next) { show(next); toast(x.id ? `You wear the cape ${x.name}` : 'No cape any more') } } })))),
            h('footer', {}, button('Back to the usual skin', { onclick: async () => { if (await ask({ title: 'Take the skin off?', text: 'You get the skin Minecraft gives to everybody.', yes: 'Take off' })) { const next = await attempt('usualSkin'); if (next) { show(next); toast('Taken off') } } } })))
    }
    const add = () => dialog(close => h('div', {}, h('header', {}, h('h2', {}, 'Add a skin'), h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: close }, icon('x'))), h('div', { class: 'body' }, h('p', { class: 'hint' }, 'A PNG picture of 64 by 64 pixels. Which arms does it have?')), h('footer', {}, [['Wide arms', false], ['Slim arms', true]].map(([word, slim]) => button(word, { onclick: async () => { close(); if (await attempt('addSkin', slim)) { toast('Skin added'); read() } } })))))
    const read = async () => {
        const list = await attempt('skins')
        if (!alive || !list) return
        shelf.replaceChildren(...list.map(x => h('article', { class: 'plate skin' }, h('div', { class: 'skin-pic' }, body(x.picture, x.slim)), h('b', { title: x.name }, x.name), h('div', { class: 'row' }, button('Wear', { disabled: !account || account.offline, 'aria-label': `Wear ${x.name}`, onclick: async event => { const at = event.currentTarget; at.disabled = true; const next = await attempt('wearSkin', x.id); at.disabled = false; if (next) { show(next); toast(`You wear ${x.name}. Servers show it when you join again`) } } }), iconButton(x.slim ? 'Change to wide arms' : 'Change to slim arms', 'refresh', { onclick: async () => { if (await attempt('changeSkin', x.id, !x.slim)) read() } }), iconButton(`Remove ${x.name}`, 'trash', { onclick: async () => { if (await ask({ title: `Remove ${x.name}?`, text: 'Only from this shelf. If you wear it, you keep it on.', yes: 'Remove', bad: true }) && await attempt('removeSkin', x.id)) read() } })))),
            ...list.length ? [] : [h('section', { class: 'plate' }, h('div', { class: 'none' }, friends('wave'), h('b', {}, 'Your shelf is empty'), h('p', {}, 'Add a skin you made or downloaded. It stays on this computer until you wear it.'), button('Add a skin', { icon: 'plus', kind: 'btn-main', onclick: add })))])
    }
    drawNow(); read()
    if (account) call('skinWorn').then(show, error => { if (alive) now.replaceChildren(h('div', { class: 'body' }, notice(error))) })
    return { same: () => {}, stop: () => { alive = false; problem.stop() }, node: h('div', { class: 'in' }, h('header', { class: 'top' }, h('div', {}, h('h1', {}, 'Skins'), h('p', {}, 'Collect them here, and change with one click.')), button('Add a skin', { icon: 'plus', kind: 'btn-main', onclick: add })), problem, h('div', { class: 'skins-page' }, now, shelf)) }
}
