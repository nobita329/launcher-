/* The Importer: a server of another host is copied to this PC over SFTP. The other side is only read. */
import { h, icon, button, size } from '../dom.js'
import { call, get, go } from '../store.js'
import { ask, attempt, notice, problemPlace, report, toast } from '../parts.js'
import { textField } from '../fields.js'
import { plate } from '../plates.js'

let open = null
export default route => {
    const wish = { address: route.address ?? '', user: route.user ?? '', password: '' }, problem = problemPlace(), place = h('div', { class: 'stack' }), chosen = new Set()
    let alive = true, busy = false
    const connect = async trust => {
        busy = true; form()
        try {
            open = { ...await call('far:open', { address: wish.address, user: wish.user, password: wish.password, trust }) }; wish.password = ''
            if (alive) { report(null); take(open) }
        } catch (error) {
            busy = false
            if (!alive) return
            form()
            if (error.code !== 'SFTP_KEY' && error.code !== 'SFTP_CHANGED') return report(error)
            report(null)
            const changed = error.code === 'SFTP_CHANGED'
            if (await ask({ title: error.title, text: `${error.text} The password was not sent yet.`, more: h('span', { class: 'path' }, error.detail), yes: changed ? 'Trust the new key' : 'Go on', bad: changed })) connect(error.detail)
        }
    }
    const form = () => {
        const locked = !!route.address
        place.replaceChildren(h('form', { class: 'plate', onsubmit: event => { event.preventDefault(); if (!busy) connect() } }, h('header', {}, h('h2', {}, 'Where is it now?')), h('div', { class: 'body' }, h('fieldset', { class: 'stack', disabled: busy },
            textField('SFTP address', wish.address, x => { wish.address = x }, { placeholder: 'sftp://node.example.com:2022', maxlength: 300, hint: locked ? 'From your panel at Radhey Host.' : 'In most panels it stands under Settings, SFTP Details.' }), h('div', { class: 'pair' }, textField('User name', wish.user, x => { wish.user = x }, { placeholder: 'name.1a2b3c4d', maxlength: 120 }), textField('Password', wish.password, x => { wish.password = x }, { type: 'password', maxlength: 500, hint: 'Usually the one of the panel. It is used for this connection and not saved.' })))),
        h('footer', {}, h('button', { class: 'btn btn-main', disabled: busy }, icon(busy ? 'refresh' : 'login', busy ? 'spin' : ''), busy ? 'Connecting' : 'Connect'))),
        plate('What happens', h('div', { class: 'body' }, h('ol', { class: 'points' }, ['You choose which files come along.', 'They are copied to this PC. On the other side nothing is changed or deleted.', 'You go through the usual steps for a new server, with these files in it.'].map((x, i) => h('li', {}, h('span', { class: 'count' }, String(i + 1)), x))), h('p', { class: 'hint' }, 'Stop the other server first if you can. A world that is being played on may be copied half old and half new.'))))
    }
    const list = async (token, way) => { const got = await attempt('far:list', token, way); if (got && alive) { open = { ...open, ...got }; take(open) } }
    const take = now => {
        chosen.clear(); for (const x of now.files) if (now.server ? x.needed : false) chosen.add(x.name)
        const go_ = button('', { icon: 'download', kind: 'btn-main', onclick: async () => {
            const got = await attempt('far:take', now.token, now.way, [...chosen])
            if (!got) return
            if (got.left.length) toast(`${got.files} files copied, ${got.left.length} could not be read`, 'bad')
            call('far:close', now.token).catch(() => {}); open = null
            go('create', { fresh: true, from: { kind: 'server', token: got.token }, title: got.found.motd?.replace(/§./g, '').split('\n')[0].trim().slice(0, 40) || got.name, version: got.found.version, kind: got.found.kind })
        } }), count = () => { go_.lastChild.textContent = chosen.size ? `Copy ${chosen.size} to this PC` : 'Choose something'; go_.disabled = !chosen.size || !!get().job }
        go_.append(''); count()
        const parts = now.way.split('/').filter(Boolean)
        place.replaceChildren(...[!now.server && notice({ title: 'This does not look like the folder of a server', text: 'It has server.properties in it. Open the folder where that file is.' }, { kind: 'warn' }),
            h('section', { class: 'plate' }, h('header', {}, h('h2', {}, now.host), h('span', { class: 'hint' }, now.way)), parts.length > 0 && h('button', { type: 'button', class: 'list-row', onclick: () => list(now.token, `/${parts.slice(0, -1).join('/')}`) }, icon('chevron-left'), 'Back'),
                h('div', { class: 'far' }, now.files.map(x => h('div', { class: 'list-row' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', 'aria-label': x.name, checked: chosen.has(x.name), onchange: event => { if (event.target.checked) chosen.add(x.name); else chosen.delete(x.name); count() } })), icon(x.folder ? 'folder' : 'file-text'), x.folder ? h('button', { type: 'button', class: 'grow plain-row', onclick: () => list(now.token, `${now.way === '/' ? '' : now.way}/${x.name}`) }, x.name, !x.needed && h('small', {}, 'Made new by itself')) : h('span', { class: 'grow' }, x.name), x.size !== null && h('small', {}, size(x.size)))), !now.files.length && h('p', { class: 'hint pad' }, 'This folder is empty.')),
                h('footer', {}, button('End the connection', { kind: 'btn-quiet', onclick: () => { call('far:close', now.token).catch(() => {}); open = null; form() } }), go_))].filter(Boolean))
    }
    if (open && !route.address) take(open); else form()
    return { same: () => { if (open && place.querySelector('.far')) place.querySelector('footer .btn-main').disabled = !chosen.size || !!get().job }, stop: () => { alive = false; problem.stop() }, node: h('div', { class: 'in narrow' }, h('button', { type: 'button', class: 'back', onclick: () => go('hosting', { tab: 'mine' }) }, icon('chevron-left'), 'My servers'), h('header', { class: 'top' }, h('div', {}, h('h1', {}, 'Importer'), h('p', {}, 'Copy a server from another host to this PC.'))), problem, place) }
}
