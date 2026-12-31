/* Lag Analyzer: what slows this server down. The settings are judged from its files, the speed is asked from the server itself. */
import { h, icon, button, size } from '../dom.js'
import { get, call } from '../store.js'
import { ask, attempt, state, toast } from '../parts.js'
import { find, isOn } from '../local.js'
import { facts, nothing, offHint, plate, waiting } from '../plates.js'
import { behindText, clockText } from '../addons/lag/logscan.js'
import { fileName } from '../addons/lag/rules.js'

const IMPACT = { high: ['bad', 'Costs a lot'], medium: ['wait', 'Costs some'], low: ['off', 'Costs a little'] }
const LEVEL = { smooth: 'ok', good: 'ok', busy: 'wait', strained: 'wait', lagging: 'bad' }

/* One bar for each part of the log. The highest one is the worst moment */
const bars = log => {
    const most = Math.max(...log.buckets.map(x => x.worstMs), 1), tip = h('p', { class: 'hint', 'aria-live': 'polite' }), usual = `Longest: ${behindText(log.worst.behindMs)} at ${clockText(log.worst.at, true)}`
    tip.textContent = usual
    return h('div', { class: 'stack' }, h('div', { class: 'bars', role: 'img', 'aria-label': `The server fell behind ${log.count} times. ${usual}` }, log.buckets.map(x => h('span', { class: 'bar-hit', onpointerenter: () => { tip.textContent = `${clockText(x.from)} to ${clockText(x.to)}: ${x.count ? `${x.count === 1 ? 'once' : `${x.count} times`}, up to ${behindText(x.worstMs)}` : 'never behind'}` }, onpointerleave: () => { tip.textContent = usual } }, h('i', { style: { height: x.count ? `${Math.max(6, x.worstMs / most * 100)}%` : '0' } })))),
        h('div', { class: 'bars-time' }, h('span', {}, clockText(log.start)), h('span', {}, clockText(log.end))), tip)
}

export default id => {
    const left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' }), now = h('div'), deep = h('div'), chosen = new Set()
    let alive = true, before = '', spark = false, page = null
    left.append(waiting('Reading the settings and the log'))
    const read = async () => {
        const found = await attempt('kit:lag', id), one = find(id)
        if (!alive || !found || !one) return
        spark = found.spark
        const { findings, log } = found, on = isOn(one)
        for (const x of [...chosen]) if (!findings.some(y => y.id === x)) chosen.delete(x)
        const change = button('', { icon: 'check', kind: 'btn-main', onclick: async () => {
            const list = findings.filter(x => chosen.has(x.id))
            if (!await ask({ title: list.length === 1 ? 'Change this setting?' : `Change ${list.length} settings?`, text: 'Only these lines of the files are written. The files as they are now stay under Files, Earlier versions.', more: h('div', { class: 'picks' }, list.map(x => h('div', { class: 'pick still' }, icon('tool'), h('span', {}, h('b', {}, x.label), h('small', {}, `${x.current} becomes ${x.suggested}`))))), yes: 'Change' })) return
            const done = await attempt('kit:setLag', id, [...chosen]); if (done) { chosen.clear(); toast('Changed, for the next start'); read() }
        } })
        const count = () => { change.lastChild.textContent = chosen.size ? `Change ${chosen.size}` : 'Nothing chosen'; change.disabled = on || !chosen.size || !!get().job }
        change.append(''); count()
        left.replaceChildren(plate('Settings', findings.length ? findings.map(x => { const [light, word] = IMPACT[x.impact]; return h('label', { class: 'advice' }, h('span', { class: 'check' }, h('input', { type: 'checkbox', checked: chosen.has(x.id), disabled: on, onchange: event => { if (event.target.checked) chosen.add(x.id); else chosen.delete(x.id); count() } })), h('span', {}, h('b', {}, x.label), h('span', { class: 'row' }, state(light, word), h('span', { class: 'swap' }, h('code', {}, x.current), icon('chevron-right'), h('code', {}, x.suggested))), h('small', {}, x.why), x.notice && h('small', {}, `What players notice: ${x.notice}`), x.depends && h('small', {}, x.depends), h('small', { class: 'from' }, `${x.key} in ${fileName(x.file)}`))) })
            : nothing('check', found.checked ? 'Nothing here slows it down' : 'No settings to look at yet', found.checked ? `${found.checked} settings were checked.` : 'The files appear when the server has started once.'),
            findings.length > 0 && h('footer', {}, on ? offHint(one) : h('span', { class: 'hint grow' }, `${found.checked} of ${found.rules} settings are in the files of this server`), change)),
        plate('When it fell behind', h('div', { class: 'body' }, log?.count ? [h('p', {}, `The server fell behind ${log.count === 1 ? 'once' : `${log.count} times`}, ${behindText(log.lostMs)} in all.`), bars(log)] : h('p', { class: 'hint' }, log ? 'The log of the last run has no line about it. That is good.' : 'There is no log yet.'))))
        profiling()
    }
    const measure = async () => {
        const one = find(id)
        if (!one || document.hidden) return
        if (one.state !== 'running') return now.replaceChildren(plate('Right now', nothing('gauge', 'The server is off', 'Start it, and its speed is measured here.')))
        const x = await call('kit:lagNow', id).catch(() => null)
        if (!alive || find(id)?.state !== 'running') return
        now.replaceChildren(plate('Right now', !x ? h('div', { class: 'body' }, h('p', { class: 'hint' }, 'This software does not tell its speed. Paper, Purpur and Minecraft from 1.20.3 on do.')) : [h('div', { class: 'body' }, h('div', { class: 'verdict' }, state(LEVEL[x.level] ?? 'off', x.word), x.cause && h('span', { class: 'badge' }, x.cause)), h('p', {}, x.detail), x.advice && h('p', { class: 'hint' }, x.advice)),
            facts([x.rates?.length ? ['Ticks per second', x.rates.map(y => `${y.tps} (${y.window})`).join(', ')] : null, x.mspt !== null && ['One tick takes', `${x.mspt} ms of 50`], x.cpu !== null && ['Processor', `${Math.round(x.cpu)}%`], x.memory !== null && ['Memory', size(x.memory)], ['Players', String(x.players)]]),
            x.table && h('div', { class: 'table' }, h('table', {}, h('thead', {}, h('tr', {}, ['Last', 'Average', 'Fastest', 'Slowest'].map(y => h('th', {}, y)))), h('tbody', {}, x.table.map(y => h('tr', {}, h('td', {}, y.window), [y.avg, y.min, y.max].map(z => h('td', {}, `${z} ms`)))))))]))
    }
    const profiling = (busy = false) => {
        const on = find(id)?.state === 'running'
        deep.replaceChildren(plate('Look inside with spark', h('div', { class: 'body' }, h('p', {}, 'spark watches the server for 30 seconds and shows which plugin, mod or mob takes the time.'), h('p', { class: 'hint' }, 'The result is uploaded to spark.lucko.me. Who has the link can read it: names of plugins, settings and how the server is set up.'), !spark && h('p', { class: 'hint' }, 'This server has no spark yet. Add it under Plugins or Mods.'), page && h('div', { class: 'row' }, state('ok', 'Ready'), button('Open the result', { icon: 'external-link', onclick: () => attempt('kit:showProfile', id) }))),
            h('footer', {}, button(busy ? 'Watching, 30 seconds' : 'Watch and upload', { icon: busy ? 'clock' : 'activity', disabled: busy || !on || !spark, onclick: async () => { profiling(true); const url = await attempt('kit:profile', id); if (url) { page = url; toast('The result is ready') } if (alive) profiling() } }))))
    }
    right.append(now, deep); read(); measure()
    const timer = setInterval(measure, 10000)
    return { node: h('div', { class: 'two' }, left, right), stop: () => { alive = false; clearInterval(timer) }, set: () => { const key = `${find(id)?.state}${!!get().job}`; if (before && key !== before) { read(); measure() } before = key } }
}
