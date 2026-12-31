/* Small pieces the pages of one server share. */
import { h, icon, button, day } from './dom.js'
import { dialog } from './parts.js'
import { isOn } from './local.js'

export const clock = time => new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
export const when = time => time ? `${day(time)}, ${clock(time)}` : 'Never'
export const plate = (title, ...inside) => h('section', { class: 'plate' }, h('header', {}, h('h2', {}, title)), ...inside)
export const facts = rows => h('dl', { class: 'facts' }, rows.filter(Boolean).map(([word, value]) => h('div', {}, h('dt', {}, word), h('dd', {}, value))))
export const offHint = (one, why = 'Stop the server to change this.', more = '') => isOn(one) && h('p', { class: `hint offline ${more}` }, icon('info-circle'), why)
/* While something is read. The same words for a screen reader and for the eye */
export const waiting = text => h('section', { class: 'plate' }, h('div', { class: 'none' }, icon('refresh', 'spin'), h('p', {}, text)))
export const nothing = (sign, title, text, ...more) => h('div', { class: 'none' }, icon(sign), h('b', {}, title), h('p', {}, text), ...more)
/* A window with one question and one field */
export const askText = ({ title, word, value = '', yes, more, most = 64, placeholder }) => new Promise(answer => {
    const field = h('input', { class: 'input', id: 'asked', value, maxlength: most, placeholder, autocomplete: 'off', spellcheck: 'false' }); let out = null
    const box = dialog(close => h('form', { method: 'dialog', onsubmit: event => { event.preventDefault(); out = field.value.trim(); close() } }, h('header', {}, h('h2', {}, title)), h('div', { class: 'body' }, h('div', { class: 'field' }, h('label', { for: 'asked' }, word), field), more), h('footer', {}, button('Cancel', { kind: 'btn-quiet', onclick: close }), h('button', { class: 'btn btn-main' }, yes))))
    box.addEventListener('close', () => answer(out)); field.select()
})
export const switchOf = (word, on, changed, more = {}) => { const one = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(!!on), 'aria-label': word, ...more, onclick: () => { const next = one.getAttribute('aria-checked') !== 'true'; one.setAttribute('aria-checked', String(next)); changed(next, () => one.setAttribute('aria-checked', String(!next))) } }); return one }
