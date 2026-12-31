/* One measured value over time: a line, three quiet marks at the side, and the exact number under the pointer. While the server
   was off nothing was measured, so the line has a gap there and no made-up points. */
import { h } from './dom.js'

const SVG = 'http://www.w3.org/2000/svg', W = 600, H = 100
const shape = (tag, cls) => { const one = document.createElementNS(SVG, tag); one.setAttribute('class', cls); return one }
const clock = (time, long) => new Intl.DateTimeFormat('en-GB', long ? { weekday: 'short', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(time))

/* `at` is the place of the value in a point, `text` writes it, `most` is the upper end of the scale */
export const graph = ({ word, at, text }) => {
    const svg = document.createElementNS(SVG, 'svg'), area = shape('path', 'area'), line = shape('path', 'line'), now = h('b'), high = h('span'), half = h('span'), first = h('span'), tip = h('div', { class: 'graph-tip', hidden: true }), hair = h('i', { class: 'graph-hair', hidden: true }), dot = h('i', { class: 'graph-dot', hidden: true })
    for (const [k, v] of [['viewBox', `0 0 ${W} ${H}`], ['preserveAspectRatio', 'none'], ['aria-hidden', 'true']]) svg.setAttribute(k, v)
    svg.append(area, line)
    const plot = h('div', { class: 'graph-plot', tabindex: 0, role: 'img' }, svg, hair, dot, tip)
    let shown = [], from = 0, wide = 1, top = 1, long = false
    const place = (time, value) => [(time - from) / wide, 1 - Math.min(1, Math.max(0, value / top))]
    const point = i => {
        const one = shown[i]
        for (const x of [hair, dot, tip]) x.hidden = !one
        if (!one) return
        const [x, y] = place(one[0], one[at])
        hair.style.setProperty('left', `${x * 100}%`); dot.style.setProperty('left', `${x * 100}%`); dot.style.setProperty('top', `${y * 100}%`)
        tip.replaceChildren(h('b', {}, text(one[at])), h('span', {}, clock(one[0], long))); tip.style.setProperty('left', `${Math.min(82, Math.max(18, x * 100))}%`)
    }
    let kept = -1
    const near = share => { let best = -1, far = Infinity; shown.forEach((x, i) => { const d = Math.abs((x[0] - from) / wide - share); if (d < far) { far = d; best = i } }); return best }
    plot.addEventListener('pointermove', event => { const box = plot.getBoundingClientRect(); point(kept = near((event.clientX - box.left) / box.width)) })
    plot.addEventListener('pointerleave', () => point(kept = -1)); plot.addEventListener('blur', () => point(kept = -1))
    plot.addEventListener('keydown', event => { const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]; if (!step || !shown.length) return; event.preventDefault(); kept = kept < 0 ? shown.length - 1 : Math.min(shown.length - 1, Math.max(0, kept + step)); point(kept) })
    return {
        node: h('figure', { class: 'graph' }, h('figcaption', {}, h('span', {}, word), now), h('div', { class: 'graph-in' }, h('div', { class: 'graph-side' }, high, half, h('span', {}, text(0))), plot), h('div', { class: 'graph-time' }, first, h('span', {}, 'now'))),
        set: (points, minutes, most) => {
            shown = points.filter(x => x[at] !== null && x[at] !== undefined); wide = minutes * 60000; from = Date.now() - wide; top = most || 1; long = minutes > 60
            const steps = shown.slice(1).map((x, i) => x[0] - shown[i][0]).sort((a, b) => a - b), pause = Math.max(15000, (steps[steps.length >> 1] ?? 0) * 3)
            let d = '', fill = '', start = null
            shown.forEach((x, i) => {
                const [a, b] = place(x[0], x[at]), X = (a * W).toFixed(1), Y = (b * H).toFixed(1), fresh = !i || x[0] - shown[i - 1][0] > pause, last = i === shown.length - 1 || shown[i + 1][0] - x[0] > pause
                d += `${fresh ? 'M' : 'L'}${X} ${Y}`; if (fresh && last) d += 'h.1'
                fill += fresh ? `M${start = X} ${H}L${X} ${Y}` : `L${X} ${Y}`; if (last) fill += `L${X} ${H}Z`
            })
            line.setAttribute('d', d); area.setAttribute('d', fill)
            const last = shown.at(-1), low = Math.min(...shown.map(x => x[at])), up = Math.max(...shown.map(x => x[at]))
            now.textContent = last ? text(last[at]) : ''
            high.textContent = text(top); half.textContent = text(top / 2); first.textContent = minutes < 60 ? `${minutes} min ago` : minutes === 60 ? '1 hour ago' : minutes < 2000 ? `${minutes / 60} hours ago` : `${minutes / 1440} days ago`
            plot.setAttribute('aria-label', last ? `${word}: now ${text(last[at])}, lowest ${text(low)}, highest ${text(up)}` : `${word}: nothing measured in this time`)
            plot.classList.toggle('empty', !last); if (kept >= 0) point(kept = Math.min(kept, shown.length - 1))
        },
        rows: () => shown.map(x => [clock(x[0], long), text(x[at])]),
    }
}
