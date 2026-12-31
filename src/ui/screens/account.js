/* The only sign-ins of the launcher: the panel and billing of Radhey Host. Nobody has to, the launcher opens without them. */
import { h, icon, button } from '../dom.js'
import { call, go } from '../store.js'
import { problemPlace, state } from '../parts.js'
import { panelDoor } from './servers.js'

export default () => {
    const problem = problemPlace(), panel = h('div', { class: 'stack' })
    let alive = true
    const plate = (...inside) => h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'Panel')), ...inside)
    const show = (sign, links = []) => panel.replaceChildren(plate(h('dl', { class: 'facts' }, h('div', {}, h('dt', {}, 'Account'), h('dd', {}, sign)), links.map(x => h('div', {}, h('dt', {}, x.name), h('dd', {}, x.account)))),
        h('footer', {}, button('Open the panel', { icon: 'gauge', onclick: () => go('panel') }), button('My servers', { icon: 'server-2', onclick: () => go('hosting', { tab: 'mine' }) }))))
    show(state('wait', 'Asking'))
    call('panelAccount').then(x => { if (alive) show(state('ok', x.name), x.links) }, error => { if (!alive) return; if (error.code === 'PANEL_SIGN_IN') panel.replaceChildren(panelDoor()); else show(state('off', 'No answer')) })
    return { stop: () => { alive = false; problem.stop() }, node: h('div', { class: 'in' }, h('header', { class: 'top' }, h('div', {}, h('h1', {}, 'Radhey Host account'), h('p', {}, 'For the panel and billing. The launcher keeps the sign-in like a browser does, and never sees your password.'))), problem,
        h('div', { class: 'two' }, panel, h('section', { class: 'plate' }, h('div', { class: 'none' }, icon('receipt'), h('b', {}, 'Billing'), h('p', {}, 'Your plans, invoices and tickets. If you are signed in there already, it opens at once.'), button('Sign in to billing', { icon: 'login', kind: 'btn-main', onclick: () => go('billing') }))))) }
}
