/* Parts that more than one screen uses. */
import { island } from './gen/island.js'
import { h, icon, button } from './dom.js'
import { get, call, go } from './store.js'

export const dark = () => document.documentElement.dataset.theme !== 'light'

/* Every instance has an island of its own, made from its id: the same one every time, as for the servers in the panel */
const drawn = new Map()
export const tile = (id, pixels = 112) => {
    const time = dark() ? 'night' : 'day'
    const key = `${id}|${time}|${pixels}`
    const canvas = h('canvas', { width: pixels, height: pixels, 'aria-hidden': 'true' })
    const paste = () => canvas.getContext('2d').drawImage(drawn.get(key), 0, 0)
    if (drawn.has(key)) paste()
    else requestAnimationFrame(() => {
        if (!drawn.has(key)) { const one = document.createElement('canvas'); one.width = one.height = pixels; island(one, id, time); drawn.set(key, one) }
        paste()
    })
    return h('span', { class: 'tile' }, canvas)
}
export const mark = () => h('span', { class: 'mark' }, icon('cloud'))
export const brand = () => h('div', { class: 'brand' }, mark(), h('span', {}, 'Radhey Launcher'))
export const friends = pose => h('img', { class: 'pals', src: `img/friends-${pose}.webp`, alt: '', width: 480, height: 400 })
export const valley = () => h('img', { src: `img/valley-${dark() ? 'night' : 'day'}.webp`, alt: '' })

export const state = (kind, word) => h('span', { class: 'state', 'data-state': kind }, word)
export const running = id => get().running.includes(id)
export const stateOf = one => {
    const job = get().job
    if (running(one.id)) return state('ok', 'Running')
    if (job?.instance === one.id) return state('wait', job.kind === 'play' && job.phase === 'start' ? 'Starting' : 'Downloading')
    if (one.crashed) return state('bad', 'Stopped with an error')
    return one.ready ? state('ok', 'Ready') : state('off', 'Not downloaded yet')
}
export const versionOf = one => `Minecraft ${one.version}${one.loader ? ` with Fabric ${one.loader.version}` : ''}`

export const notice = ({ title, text, detail }, { kind = 'bad', close, action } = {}) => h('div', { class: 'notice', 'data-kind': kind, role: kind === 'bad' ? 'alert' : 'status' },
    icon(kind === 'ok' ? 'check' : kind === 'bad' ? 'alert-triangle' : 'info-circle'),
    h('div', {}, h('b', {}, title), text && h('p', {}, text), detail && h('code', {}, detail)),
    action,
    close && h('button', { type: 'button', class: 'x', 'aria-label': 'Close message', onclick: close }, icon('x')))

let toasts
export const toast = (text, kind = 'ok') => {
    toasts ??= document.body.appendChild(h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }))
    const one = h('div', { class: 'toast', 'data-kind': kind }, text)
    toasts.append(one)
    setTimeout(() => one.remove(), 4500)
}

/* The last problem stays on the page until it is closed or the next attempt begins */
let problem = null
const listeners = new Set()
export const onProblem = run => { listeners.add(run); return () => listeners.delete(run) }
export const lastProblem = () => problem
export const report = found => { problem = found; listeners.forEach(run => run()) }
export const attempt = async (name, ...args) => {
    report(null)
    try { return await call(name, ...args) }
    catch (error) {
        if (!error.code) console.error(error)
        report(error.code ? error : { title: 'Something went wrong in the launcher', detail: String(error.message ?? error) })
        return undefined
    }
}
export const problemPlace = () => {
    const place = h('div', { class: 'problem' })
    const draw = () => {
        place.replaceChildren(...problem ? [notice(problem, { close: () => report(null) })] : [])
        place.hidden = !problem
    }
    draw()
    place.stop = onProblem(draw)
    return place
}

export const play = one => attempt('play', one.id)
export const playButton = (one, big) => {
    const { job, account } = get()
    if (running(one.id)) return button('Stop', { icon: 'player-stop', kind: big ? 'btn-big' : '', onclick: async () => { if (await ask({ title: 'Stop the game?', text: 'It ends at once. What happened in your world since the last save can be lost.', yes: 'Stop the game', bad: true })) attempt('stop', one.id) } })
    return button('Play', { icon: 'player-play', kind: big ? 'btn-main btn-big' : '', disabled: !!job || !account, 'aria-label': `Play ${one.name}`, onclick: () => { play(one); if (!big) go('home', { instance: one.id }) } })
}

/* Progress */
export const PHASES = { check: 'Checking files', java: 'Downloading Java', game: 'Downloading Minecraft', assets: 'Downloading sounds and textures', loader: 'Downloading Fabric', mods: 'Downloading mods', start: 'Starting the game' }
export const blocks = () => {
    const fill = h('i')
    const bar = h('div', { class: 'blocks', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Progress' }, fill)
    bar.set = job => {
        const known = job.total > 0
        const part = known ? Math.min(100, Math.floor(job.done / job.total * 100)) : 0
        bar.classList.toggle('busy', !known)
        fill.style.setProperty('--part', `${part}%`)
        if (known) bar.setAttribute('aria-valuenow', part); else bar.removeAttribute('aria-valuenow')
    }
    return bar
}

/* A window. `make` gets a function that closes it */
export const dialog = make => {
    const box = h('dialog', { class: 'dialog' })
    const close = () => box.close()
    box.addEventListener('close', () => box.remove())
    box.append(make(close))
    document.body.append(box)
    box.showModal()
    return box
}
export const ask = ({ title, text, yes, bad }) => new Promise(answer => {
    let sure = false
    const box = dialog(close => h('div', {}, 
        h('div', { class: 'body' }, h('h2', {}, title), h('p', { class: 'hint' }, text)),
        h('footer', {}, button('Cancel', { kind: 'btn-quiet', onclick: close }), button(yes, { kind: bad ? 'btn-bad' : 'btn-main', onclick: () => { sure = true; close() } }))))
    box.addEventListener('close', () => answer(sure))
})
