/* Questions to the servers. An answer is JSON or a problem with a name. */
import { LauncherError, cancelled, known } from './errors.js'

let agent = 'java-edition-launcher'
export const introduce = name => { agent = name }
export const who = () => agent
export const pause = (ms, signal) => new Promise((yes, no) => {
    if (signal?.aborted) return no(cancelled())
    const stop = () => { clearTimeout(timer); no(cancelled()) }
    const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); yes() }, ms)
    signal?.addEventListener('abort', stop, { once: true })
})
/* One request. The caller looks at the status himself. */
export const request = async (url, { signal, wait = 20000, ...options } = {}) => {
    const limit = AbortSignal.timeout(wait)
    try {
        return await fetch(url, { ...options, headers: { 'user-agent': agent, accept: 'application/json', ...options.headers }, signal: signal ? AbortSignal.any([signal, limit]) : limit })
    } catch (error) {
        if (signal?.aborted) throw cancelled()
        if (error.name === 'TimeoutError') throw new LauncherError('OFFLINE', `No answer from ${new URL(url).host}`)
        throw known(error)
    }
}
/* Asks for JSON, again when the server or the network stumbles */
export const ask = async (url, { signal, tries = 3, text = false, ...options } = {}) => {
    for (let i = 1; ; i++) {
        try {
            const answer = await request(url, { signal, ...options })
            if (answer.ok) { const body = await answer.text(); return text ? body : JSON.parse(body) }
            await answer.body?.cancel()
            const error = new LauncherError(answer.status === 404 ? 'NOT_FOUND' : 'SERVER_DOWN', `${new URL(url).host} answered ${answer.status}`)
            error.status = answer.status
            throw error
        } catch (error) {
            if (signal?.aborted) throw cancelled()
            const one = error instanceof SyntaxError ? new LauncherError('SERVER_DOWN', `${new URL(url).host} sent something unreadable`) : known(error)
            const again = one.code === 'OFFLINE' || (one.code === 'SERVER_DOWN' && (!one.status || one.status >= 500 || one.status === 429))
            if (!again || i >= tries) throw one
            await pause(400 * 3 ** (i - 1), signal)
        }
    }
}
