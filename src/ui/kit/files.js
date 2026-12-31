/* The files of a server: open, edit, and everything else a file manager does. Nothing here can leave the folder of the server. */
import { h, icon, button, iconButton, size } from '../dom.js'
import { call, get, go } from '../store.js'
import { ask, attempt, dialog, menuAt, notice, toast } from '../parts.js'
import { find, isOn } from '../local.js'
import { askText, when } from '../plates.js'

const ZIP = /\.(zip|jar|mrpack)$/i
export default (id, route) => {
    const way = route.way ?? '', parts = way.split('/').filter(Boolean), list = h('section', { class: 'plate' }), place = h('div'), to = (next, file) => go('host', { id, tab: 'files', way: next, ...file && { file } }), full = name => [...parts, name].join('/')
    let alive = true, edited = false, all = [], turn = 0, before = ''
    const run = async (word, ...call_) => { const out = await attempt(...call_); if (out !== undefined && out !== false) { toast(typeof word === 'function' ? word(out) : word); read() } return out }
    const search = h('input', { class: 'input', type: 'search', placeholder: 'Search all files by name', 'aria-label': 'Search all files by name', spellcheck: 'false', oninput: () => { const mine = ++turn; setTimeout(async () => { if (mine !== turn || !alive) return; const words = search.value.trim(); if (words.length < 2) return draw(); const found = await call('kit:find', id, words).catch(() => []); if (alive && mine === turn) list.replaceChildren(...found.length ? found.map(x => { const at = x.way.split('/'), name = at.pop(); return h('div', { class: 'list-row' }, icon('file-text'), h('button', { type: 'button', class: 'grow plain-row', onclick: () => to(at.join('/')) }, name, h('small', {}, `${at.join(' / ') || 'server'}  ·  ${size(x.size)}  ·  ${when(x.time)}`))) }) : [h('p', { class: 'hint pad' }, 'No file has this in its name.')]) }, 300) } })
    const more = (x, off) => event => menuAt(event.currentTarget, [
        ['pencil', 'Rename', async () => { const name = await askText({ title: `Rename ${x.name}`, word: 'Name', value: x.name, yes: 'Rename', most: 120 }); if (name && name !== x.name) run('Renamed', 'kit:rename', id, full(x.name), name) }, { disabled: off }],
        ['copy', 'Make a copy', () => run(name => `Copied as ${name}`, 'kit:twice', id, full(x.name))],
        ['archive', 'Pack as a zip file', () => run(name => `Packed as ${name}`, 'kit:fold', id, full(x.name)), { disabled: !!get().job }],
        !x.folder && ZIP.test(x.name) && ['package', 'Unpack', () => run(name => `Unpacked into ${name}`, 'kit:unfold', id, full(x.name)), { disabled: off || !!get().job }],
        x.text && ['clock', 'Earlier versions', () => versions(x.name)],
        ['trash', 'Delete', async () => { if (await ask({ title: `Delete ${x.name}?`, text: 'It goes to the recycle bin of this computer.', yes: 'Delete', bad: true })) run('Deleted', 'host:dropFile', id, full(x.name)) }, { bad: true, disabled: off }],
    ])
    const draw = () => {
        const off = isOn(find(id))
        list.replaceChildren(...parts.length ? [h('button', { type: 'button', class: 'list-row', onclick: () => to(parts.slice(0, -1).join('/')) }, icon('chevron-left'), 'Back')] : [], ...all.map(x => h('div', { class: 'list-row' }, icon(x.folder ? 'folder' : 'file-text'), x.folder || x.text ? h('button', { type: 'button', class: 'grow plain-row', onclick: () => x.folder ? to(full(x.name)) : to(way, x.name) }, x.name, h('small', {}, x.folder ? 'Folder' : `${size(x.size)}  ·  ${when(x.time)}`)) : h('span', { class: 'grow' }, x.name, h('small', {}, `${size(x.size)}  ·  ${when(x.time)}`)), iconButton(`More for ${x.name}`, 'dots', { 'aria-haspopup': 'menu', onclick: more(x, off) }))), ...all.length ? [] : [h('p', { class: 'hint pad' }, 'This folder is empty.')])
    }
    const read = async () => { try { const found = await call('host:files', id, way); if (alive) { all = found; draw() } } catch (error) { if (alive) list.replaceChildren(h('div', { class: 'body' }, notice(error))) } }

    /* What a text file was before. Choosing one puts it into the editor; it counts only when it is saved */
    const versions = async (file, use) => {
        const at = full(file), found = await attempt('kit:versions', id, at)
        if (!found) return
        dialog(close => {
            const text = h('textarea', { class: 'input code-area', readonly: true, 'aria-label': 'Content', hidden: true }), pick = button('Put it into the editor', { icon: 'refresh', kind: 'btn-main', disabled: true, onclick: () => { close(); if (use) use(text.value); else { waiting_ = text.value; to(way, file) } } })
            const rows = found.map(x => h('button', { type: 'button', class: 'pick', 'aria-pressed': 'false', onclick: async event => { rows.forEach(y => y.setAttribute('aria-pressed', String(y === event.currentTarget))); const old = await attempt('kit:version', id, at, x.time); if (old !== undefined) { text.value = old; text.hidden = pick.disabled = false } } }, icon('clock'), h('span', {}, h('b', {}, when(x.time)), h('small', {}, size(x.size)))))
            return h('div', {}, h('header', {}, h('h2', {}, `Earlier versions of ${file}`), h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: close }, icon('x'))), h('div', { class: 'body' }, h('p', { class: 'hint' }, found.length ? 'Kept every time the launcher changes this file, twenty at most.' : 'The launcher has not changed this file yet. From the next change on its old text is kept here.'), h('div', { class: 'picks' }, rows), text), found.length > 0 && h('footer', {}, pick))
        }).classList.add('wide')
    }
    const edit = async file => {
        const at = full(file), text = await attempt('host:file', id, at)
        if (!alive || text === undefined) return to(way)
        const area = h('textarea', { class: 'input code-area', value: waiting_ ?? text, spellcheck: 'false', 'aria-label': file, oninput: () => { edited = true } })
        edited = waiting_ !== null; waiting_ = null
        const save = async () => { if (await attempt('host:writeFile', id, at, area.value)) { edited = false; toast('Saved') } }
        area.addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); save() } })
        place.replaceChildren(h('section', { class: 'plate' }, h('header', {}, h('h2', {}, file), button('Earlier versions', { icon: 'clock', onclick: () => versions(file, old => { area.value = old; edited = true }) })), h('div', { class: 'body' }, isOn(find(id)) && h('p', { class: 'hint' }, 'The server is running. It reads most files only at its start, and may write over this one.'), area), h('footer', {}, button('Close', { kind: 'btn-quiet', onclick: async () => { if (!edited || await ask({ title: 'Close without saving?', text: 'What you changed in this file is lost.', yes: 'Close', bad: true })) to(way) } }), button('Save', { icon: 'device-floppy', kind: 'btn-main', onclick: save }))))
    }
    const fresh = folder => async () => { const name = await askText({ title: folder ? 'New folder' : 'New file', word: 'Name', value: folder ? '' : 'notes.txt', yes: 'Create', most: 120 }); if (name && await run('Created', 'kit:fresh', id, way, name, folder) && !folder) to(way, name) }
    const link = async () => { const address = await askText({ title: 'Download a file into this folder', word: 'Link', placeholder: 'https://', yes: 'Download', most: 2000, more: h('p', { class: 'hint' }, 'Only from places you trust. A plugin can do everything on this PC that you can.') }); if (address) run(name => `${name} is here`, 'kit:link', id, way, address) }
    const add = button('Add', { icon: 'plus', 'aria-haspopup': 'menu', onclick: event => menuAt(event.currentTarget, [['file-text', 'New file', fresh(false)], ['folder', 'New folder', fresh(true)], ['file-import', 'A file from this PC', () => run(name => `${name} is here`, 'kit:bring', id, way)], ['download', 'From a link', link, { disabled: !!get().job }]]) })
    if (route.file) edit(route.file); else { place.append(list); read() }
    return { stop: () => { alive = false }, set: () => { const key = String(isOn(find(id))); if (before && key !== before && !route.file && !search.value) draw(); before = key }, node: h('div', {}, h('div', { class: 'tools' }, h('span', { class: 'path grow' }, ['server', ...parts].join(' / ')), !route.file && add, button('Open in Explorer', { icon: 'external-link', onclick: () => attempt('host:folder', id) })), !route.file && h('div', { class: 'tools' }, h('div', { class: 'search' }, icon('search'), search)), place) }
}
/* the old text somebody chose in the list, on its way into the editor */
let waiting_ = null
