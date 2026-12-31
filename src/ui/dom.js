/* The smallest helper that is enough: makes elements, never from a string of HTML, so a text from outside stays a text. */
import paths from './icons.js'

const SVG = 'http://www.w3.org/2000/svg'
export const icon = (name, cls) => mark(paths[name], cls)
/* A sign that comes from the panel, for the same field of 24 by 24 */
export const mark = (d, cls) => {
    const svg = document.createElementNS(SVG, 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    if (cls) svg.setAttribute('class', cls)
    const path = document.createElementNS(SVG, 'path')
    path.setAttribute('d', d)
    svg.append(path)
    return svg
}
export const h = (tag, props, ...children) => {
    const one = document.createElement(tag)
    for (const [key, value] of Object.entries(props ?? {})) {
        if (value === undefined || value === null || value === false) continue
        if (key.startsWith('on')) one.addEventListener(key.slice(2), value)
        else if (key === 'class') one.className = value
        else if (key === 'style') for (const [k, v] of Object.entries(value)) one.style.setProperty(k, v)
        else if (['value', 'checked', 'disabled', 'textContent', 'selected'].includes(key)) one[key] = value
        else one.setAttribute(key, value === true ? '' : value)
    }
    one.append(...children.flat(3).filter(x => x !== null && x !== undefined && x !== false))
    return one
}
export const button = (label, { icon: name, kind = '', ...props } = {}) =>
    h('button', { type: 'button', class: `btn ${kind}`.trim(), ...props }, name && icon(name), label)
export const iconButton = (label, name, props = {}) =>
    h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': label, title: label, ...props }, icon(name))

export const size = bytes => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`
export const number = n => new Intl.NumberFormat('en').format(n)
export const day = time => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(time))
export const ago = time => {
    if (!time) return 'Not played yet'
    const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 864e5)
    return days <= 0 ? 'Played today' : days === 1 ? 'Played yesterday' : days < 30 ? `Played ${days} days ago` : `Played ${day(time)}`
}
