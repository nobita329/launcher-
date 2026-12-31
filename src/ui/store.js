/* What the main process knows, as the screens see it. The main process sends the whole state after every change and the
   progress of a download in between; the screens never keep a second truth of their own. */
const bridge = window.launcher
let state = null
let route = { name: 'home' }
const watchers = new Set()
const progress = new Set()
const troubles = new Set()
const sites = new Set()
// The servers on this computer change every few seconds while they run, so they have a way of their own: a page is not drawn anew for them
let host = null
const hosts = new Set()
const lines = new Set()

export const get = () => state
export const where = () => route
// `name` is the page, whatever else is handed over
export const go = (name, more = {}) => { route = { ...more, name }; tell() }
export const watch = run => { watchers.add(run); return () => watchers.delete(run) }
export const onProgress = run => { progress.add(run); return () => progress.delete(run) }
/* A problem that nobody asked about, for example a game that crashed */
export const onTrouble = run => { troubles.add(run) }
/* The panel or the website inside the launcher went somewhere */
export const onSite = run => { sites.add(run); return () => sites.delete(run) }
export const servers = () => host
/* The news about them comes a moment after the answer to a call. Whoever needs a server that was just made asks for the list first */
export const freshServers = async () => { host = await call('host:state'); hosts.forEach(run => run()) }
export const onServers = run => { hosts.add(run); return () => hosts.delete(run) }
/* What a server writes: { id, lines } */
export const onLines = run => { lines.add(run); return () => lines.delete(run) }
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
/* Who is signed in to the panel, or null. The menu shows it, and only the menu is drawn anew for it */
let member = null, asking = null
const members = new Set()
export const who = () => member
export const onWho = run => { members.add(run); return () => members.delete(run) }
export const askWho = () => asking ??= call('panelAccount').then(x => x ?? null, error => error.code === 'PANEL_SIGN_IN' ? null : member).then(x => { asking = null; member = x; members.forEach(run => run()) })
export const start = async () => {
    bridge.on('state', next => { state = next; tell() })
    bridge.on('problem', found => troubles.forEach(run => run(found)))
    bridge.on('site', now => sites.forEach(run => run(now)))
    bridge.on('progress', job => { if (state) state.job = job; progress.forEach(run => run(job)) })
    bridge.on('host', next => { host = next; hosts.forEach(run => run()) })
    bridge.on('console', now => lines.forEach(run => run(now)))
    ;[state, host] = await Promise.all([call('state'), call('host:state')])
}
