/* What the main process knows, as the screens see it. The main process sends the whole state after every change and the
   progress of a download in between; the screens never keep a second truth of their own. */
const bridge = window.launcher
let state = null
let route = { name: 'home' }
const watchers = new Set()
const progress = new Set()
const troubles = new Set()

export const get = () => state
export const where = () => route
export const go = (name, more = {}) => { route = { name, ...more }; tell() }
export const watch = run => { watchers.add(run); return () => watchers.delete(run) }
export const onProgress = run => { progress.add(run); return () => progress.delete(run) }
/* A problem that nobody asked about, for example a game that crashed */
export const onTrouble = run => { troubles.add(run) }
const tell = () => watchers.forEach(run => run())

export class Problem extends Error {
    constructor({ code, title, text, detail }) { super(title); Object.assign(this, { code, title, text, detail }) }
}
/* Every call answers { ok, value } or { ok: false, error }. A cancelled job is no error: it answers with undefined. */
export const call = async (name, ...args) => {
    const answer = await bridge.call(name, ...args)
    if (answer.ok) return answer.value
    if (answer.error.code === 'CANCELLED') return undefined
    throw new Problem(answer.error)
}
export const start = async () => {
    bridge.on('state', next => { state = next; tell() })
    bridge.on('problem', found => troubles.forEach(run => run(found)))
    bridge.on('progress', job => { if (state) state.job = job; progress.forEach(run => run(job)) })
    state = await call('state')
}
