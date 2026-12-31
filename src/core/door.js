/* The way back from a sign-in in the browser of the player: a small server on this computer, which the last page there goes to.
   It is open only as long as somebody signs in, and only this computer can reach it. */
import { createServer } from 'node:http'
import { LauncherError, cancelled } from './errors.js'

const page = (title, text) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Radhey Launcher</title><style>:root{color-scheme:dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#09090a;color:#f4f4f5;font:18px/1.6 system-ui,sans-serif}main{max-width:26rem;margin:2rem;padding:2rem 2.25rem;background:#111113;border:1px solid #37373d;border-radius:8px;corner-shape:notch}h1{margin:0 0 .5rem;font-size:1.75rem;line-height:1.15}p{margin:0;color:#a8a8b0}</style><main><h1>${title}</h1><p>${text}</p></main></html>`

/* `open(port)` sends the browser on its way as soon as the door is there. `mine(params)` says whether an answer belongs to the
   question that was asked. Gives back what the answer says: a code, or an error */
export const door = async ({ open, mine, signal, limit = 10 * 60000 }) => {
    const servers = [], end = AbortSignal.any([AbortSignal.timeout(limit), ...signal ? [signal] : []])
    try {
        return await new Promise((yes, no) => {
            end.addEventListener('abort', () => no(signal?.aborted ? cancelled() : new LauncherError('SIGN_IN_LATE')), { once: true })
            const hear = (q, r) => {
                const url = new URL(q.url, 'http://localhost'), found = url.searchParams
                const say = (status, title, text) => { r.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", connection: 'close' }); r.end(page(title, text)) }
                if (q.method !== 'GET' || url.pathname !== '/' || (!found.has('code') && !found.has('error'))) return say(404, 'Nothing here', 'Go back to the launcher.')
                // Only the answer to our own question counts
                if (!mine(found)) return say(400, 'This is not the right page', 'Go back to the launcher and start the sign-in again.')
                if (found.has('error')) say(200, 'Not signed in', 'You can close this page and go back to the launcher.')
                else say(200, 'You can close this page', 'Radhey Launcher goes on by itself.')
                yes(found)
            }
            // localhost is 127.0.0.1 in one browser and ::1 in the other
            const first = createServer(hear)
            servers.push(first)
            first.once('error', error => no(new LauncherError('SIGN_IN_FAILED', error.message)))
            first.listen(0, '127.0.0.1', () => {
                const { port } = first.address(), second = createServer(hear)
                second.once('error', () => {})
                second.listen(port, '::1')
                servers.push(second)
                Promise.resolve().then(() => open(port)).catch(no)
            })
        })
    } finally { for (const one of servers) { one.close(); one.closeIdleConnections() } }
}
