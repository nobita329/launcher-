import { h, icon, button } from '../dom.js'
import { call, go } from '../store.js'
import { dialog, notice } from '../parts.js'

/* Version and mod loader, used by the window for a new instance and by the settings of an existing one */
export const versionFields = ({ version, loader }, changed = () => {}) => {
    const select = h('select', { class: 'input', id: 'version', disabled: true }, h('option', {}, 'Loading the list'))
    const all = h('input', { type: 'checkbox', checked: false })
    const plain = h('input', { type: 'radio', name: 'loader', value: '', checked: !loader })
    const fabric = h('input', { type: 'radio', name: 'loader', value: 'fabric', checked: !!loader })
    const about = h('small', {}, 'Needed for mods.')
    const trouble = h('div')
    let list = null
    let builds = []
    const kind = { release: '', snapshot: ', snapshot', old_beta: ', beta', old_alpha: ', alpha' }
    const fill = () => {
        const keep = select.value && list.versions.some(x => x.id === select.value) ? select.value : version ?? list.latest.release
        const some = list.versions.filter(x => all.checked || x.type === 'release' || x.id === keep)
        select.replaceChildren(...some.map(x => h('option', { value: x.id, selected: x.id === keep }, `${x.id}${kind[x.type] ?? ''}${x.id === list.latest.release ? ', newest' : ''}`)))
        select.disabled = false
    }
    const look = async () => {
        const asked = select.value
        fabric.disabled = true; about.textContent = 'Looking for Fabric'
        try { const found = await call('fabric', asked); if (asked !== select.value) return; builds = found } catch { builds = []; if (asked === select.value) about.textContent = 'Fabric cannot be reached right now.'; return }
        fabric.disabled = !builds.length
        if (!builds.length && fabric.checked) plain.checked = true
        about.textContent = builds.length ? 'Needed for mods.' : `There is no Fabric for ${asked}.`
        changed()
    }
    const ready = (async () => {
        try { list = await call('versions'); fill(); await look() }
        catch (error) { select.replaceChildren(h('option', {}, version ?? 'No versions')); trouble.replaceChildren(notice(error)) }
    })()
    select.addEventListener('change', () => { changed(); look() })
    all.addEventListener('change', fill)
    for (const one of [plain, fabric]) one.addEventListener('change', changed)
    return {
        ready,
        nodes: [trouble,
            h('div', { class: 'field' }, h('label', { for: 'version' }, 'Minecraft version'), select, h('label', { class: 'check hint' }, all, 'Show snapshots and old versions too')),
            h('fieldset', { class: 'field' }, h('span', { class: 'label' }, 'Mod loader'), h('div', { class: 'choices' },
                h('label', { class: 'choice' }, plain, h('span', {}, h('b', {}, 'None'), h('small', {}, 'The game as it is.'))),
                h('label', { class: 'choice' }, fabric, h('span', {}, h('b', {}, 'Fabric'), about))))],
        read: () => list && ({ version: select.value, loader: fabric.checked && !fabric.disabled ? { kind: 'fabric', version: loader && version === select.value ? loader.version : builds[0] } : null }),
        list: () => list,
    }
}

/* `wish` may bring a version and a name, and `then` gets the new instance */
export const newInstance = wish => {
    const want = wish instanceof Event ? {} : wish ?? {}
    const name = h('input', { class: 'input', id: 'name', maxlength: 40, value: want.name ?? '', placeholder: 'Survival', autocomplete: 'off', spellcheck: 'false' })
    const fields = versionFields({ version: want.version ?? undefined })
    const trouble = h('div')
    dialog(close => h('form', { method: 'dialog', onsubmit: async event => {
        event.preventDefault()
        const picked = fields.read()
        if (!picked) return
        try {
            const one = await call('create', { name: name.value.trim() || `Minecraft ${picked.version}`, ...picked })
            close()
            if (want.then) want.then(one); else go('home', { instance: one.id })
        } catch (error) { trouble.replaceChildren(notice(error)) }
    } },
    h('header', {}, h('h2', {}, 'New instance'), h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: close }, icon('x'))),
    h('div', { class: 'body' }, h('div', { class: 'field' }, h('label', { for: 'name' }, 'Name'), name), fields.nodes, trouble),
    h('footer', {}, button('Cancel', { kind: 'btn-quiet', onclick: close }), h('button', { class: 'btn btn-main' }, 'Create'))))
}
