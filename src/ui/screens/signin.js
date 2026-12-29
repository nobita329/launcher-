import { h, icon, button } from '../dom.js'
import { get, call } from '../store.js'
import { brand, valley, attempt, problemPlace } from '../parts.js'

const microsoft = () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 21 21'); svg.setAttribute('class', 'ms'); svg.setAttribute('aria-hidden', 'true')
    for (const [x, y, fill] of [[0, 0, '#f25022'], [11, 0, '#7fba00'], [0, 11, '#00a4ef'], [11, 11, '#ffb900']]) {
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
        for (const [k, v] of Object.entries({ x, y, width: 10, height: 10, fill })) r.setAttribute(k, v)
        svg.append(r)
    }
    return svg
}

export default () => {
    const { signIn, app } = get()
    const problem = problemPlace()
    let inside
    if (!app.clientId) {
        const field = h('input', { class: 'input', id: 'client-id', placeholder: '00000000-0000-0000-0000-000000000000', autocomplete: 'off', spellcheck: 'false' })
        inside = h('form', { class: 'stack', onsubmit: event => { event.preventDefault(); attempt('setClientId', field.value) } },
            h('h1', {}, 'One step before sign-in'),
            h('p', {}, 'This copy has no Microsoft application ID yet. Whoever publishes the launcher creates one at Microsoft and enters it here or in the build.'),
            h('div', { class: 'field' }, h('label', { for: 'client-id' }, 'Application (client) ID'), field, h('p', { class: 'hint' }, 'The README explains where it comes from. It is not a password.')),
            problem, h('button', { class: 'btn btn-main' }, 'Save ID'))
    } else if (signIn?.step === 'code') {
        inside = h('div', { class: 'stack' }, h('h1', {}, 'Enter this code'), h('p', {}, 'Open the page of Microsoft on any device and type in the code.'),
            h('div', { class: 'code' }, h('b', {}, signIn.code), h('span', { class: 'hint' }, signIn.address.replace(/^https:\/\/(www\.)?/, ''))),
            button('Copy code and open the page', { icon: 'copy', kind: 'btn-main', onclick: () => attempt('openCodePage') }),
            h('p', { class: 'row hint', role: 'status' }, icon('refresh', 'spin'), 'Waiting for Microsoft'),
            button('Cancel', { kind: 'btn-quiet', onclick: () => call('cancelSignIn') }))
    } else if (signIn) {
        inside = h('div', { class: 'stack' }, h('h1', {}, signIn.step === 'browser' ? 'Finish in your browser' : 'Signing you in'),
            h('p', {}, signIn.step === 'browser' ? 'The sign-in page of Microsoft is open in your browser. Come back here when it says that you can close it.' : 'Checking your account with Xbox and Minecraft.'),
            h('p', { class: 'row hint', role: 'status' }, icon('refresh', 'spin'), signIn.step === 'browser' ? 'Waiting for Microsoft' : 'This takes a few seconds'),
            h('div', { class: 'row' }, button('Cancel', { onclick: () => call('cancelSignIn') }),
                signIn.step === 'browser' && button('Use a code instead', { kind: 'btn-quiet', onclick: async () => { await call('cancelSignIn'); attempt('signIn', 'code') } })))
    } else {
        inside = h('div', { class: 'stack' }, h('h1', {}, 'Sign in'), h('p', {}, 'With the Microsoft account that owns Minecraft: Java Edition.'), problem,
            h('button', { type: 'button', class: 'btn btn-main', onclick: () => attempt('signIn', 'browser') }, microsoft(), 'Sign in with Microsoft'),
            h('p', { class: 'hint' }, 'Your password stays with Microsoft: the sign-in opens in your browser and the launcher never sees it. ',
                h('button', { type: 'button', class: 'plain', onclick: () => attempt('signIn', 'code') }, 'Use a code instead')),
            app.ownId && h('p', { class: 'hint' }, h('button', { type: 'button', class: 'plain', onclick: () => attempt('setClientId', null) }, 'Change the application ID')))
    }
    return {
        node: h('div', { class: 'gate' },
            h('div', { class: 'gate-form' }, brand(), h('main', { class: 'gate-in' }, inside),
                h('p', { class: 'fine' }, 'Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.')),
            h('div', { class: 'gate-pic' }, valley())),
        stop: problem.stop,
    }
}
