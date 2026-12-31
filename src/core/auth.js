/* The official sign-in: Microsoft, Xbox, Minecraft. The launcher never sees a password. Steps as described on
   minecraft.wiki/w/Microsoft_authentication and in the documents of the Microsoft identity platform. */
import { createHash, randomBytes } from 'node:crypto'
import { door } from './door.js'
import { LauncherError } from './errors.js'
import { pause, request } from './net.js'

export const HOSTS = {
    microsoft: 'https://login.microsoftonline.com/consumers/oauth2/v2.0',
    xbox: 'https://user.auth.xboxlive.com/user/authenticate',
    xsts: 'https://xsts.auth.xboxlive.com/xsts/authorize',
    minecraft: 'https://api.minecraftservices.com',
}
const SCOPE = 'XboxLive.signin offline_access'

const trouble = ({ error, error_description: text = '' }) => {
    const detail = `${error}: ${text.split(/\r?\n|Trace ID/)[0].trim()}`
    if (error === 'access_denied' || error === 'authorization_declined') return new LauncherError('SIGN_IN_REFUSED')
    if (error === 'expired_token' || error === 'code_expired') return new LauncherError('SIGN_IN_LATE')
    if (error === 'temporarily_unavailable' || error === 'server_error') return new LauncherError('SERVER_DOWN', detail)
    if (/AADSTS(700016|90013|900144|50020)\b/.test(text) || (error === 'unauthorized_client' && /not found|does not exist/i.test(text))) return new LauncherError('CLIENT_ID_UNKNOWN', detail)
    if (/AADSTS(7000218|70002|50011|9002331|9002346|9002326|700025|500113)\b/.test(text) || error === 'unauthorized_client' || error === 'invalid_client') return new LauncherError('CLIENT_ID_SETUP', detail)
    return new LauncherError('SIGN_IN_FAILED', detail)
}
const XBOX = { 2148916227: 'XBOX_BANNED', 2148916233: 'XBOX_NONE', 2148916235: 'XBOX_COUNTRY', 2148916236: 'XBOX_ADULT', 2148916237: 'XBOX_ADULT', 2148916238: 'XBOX_CHILD' }

const body = async answer => { try { return JSON.parse(await answer.text()) } catch { return {} } }
const down = (answer, name) => new LauncherError('SERVER_DOWN', `${name} answered ${answer.status}`)

export class Auth {
    constructor(clientId, hosts = {}) { this.clientId = clientId; this.hosts = { ...HOSTS, ...hosts } }
    async form(path, fields, signal, wait) {
        const answer = await request(`${this.hosts.microsoft}/${path}`, { signal, wait, method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: this.clientId, ...fields }).toString() })
        const data = await body(answer)
        if (answer.ok) return data
        if (data.error) throw Object.assign(trouble(data), { microsoft: data.error })
        throw down(answer, 'Microsoft')
    }

    /* Way one: the browser of the player, which comes back to a small server on this computer */
    async browser({ open, signal }) {
        const secret = randomBytes(48).toString('base64url')
        const state = randomBytes(24).toString('base64url')
        const found = await door({ signal, mine: x => x.get('state') === state, open: port => {
            this.redirect = `http://localhost:${port}`
            const challenge = createHash('sha256').update(secret).digest('base64url')
            open(`${this.hosts.microsoft}/authorize?${new URLSearchParams({ client_id: this.clientId, response_type: 'code', redirect_uri: this.redirect, response_mode: 'query', scope: SCOPE, state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' })}`)
        } })
        if (found.has('error')) throw trouble(Object.fromEntries(found))
        return this.form('token', { grant_type: 'authorization_code', code: found.get('code'), redirect_uri: this.redirect, code_verifier: secret, scope: SCOPE }, signal)
    }
    /* Way two: a short code that is typed in on any device */
    async code({ show, signal }) {
        const one = await this.form('devicecode', { scope: SCOPE }, signal)
        show({ code: one.user_code, address: one.verification_uri })
        const end = Date.now() + one.expires_in * 1000
        for (let wait = one.interval ?? 5; ;) {
            await pause(wait * 1000, signal)
            if (Date.now() > end) throw new LauncherError('SIGN_IN_LATE')
            try { return await this.form('token', { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: one.device_code }, signal) }
            catch (error) {
                if (error.microsoft === 'slow_down') wait += 5
                else if (error.microsoft !== 'authorization_pending' && error.code !== 'OFFLINE') throw error
            }
        }
    }
    async again(refresh, signal) {
        try { return await this.form('token', { grant_type: 'refresh_token', refresh_token: refresh, scope: SCOPE }, signal, 10000) }
        catch (error) { if (error.microsoft === 'invalid_grant' || error.microsoft === 'interaction_required') throw new LauncherError('SIGN_IN_AGAIN'); throw error }
    }

    async post(url, data, signal) { return request(url, { signal, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }) }
    /* From the key of Microsoft to the player: name, id, skin, and whether the game was bought */
    async player(microsoft, signal) {
        let answer = await this.post(this.hosts.xbox, { Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: `d=${microsoft}` }, RelyingParty: 'http://auth.xboxlive.com', TokenType: 'JWT' }, signal)
        if (!answer.ok) throw answer.status >= 500 ? down(answer, 'Xbox') : new LauncherError('SIGN_IN_FAILED', `Xbox answered ${answer.status}`)
        const xbox = await body(answer)
        answer = await this.post(this.hosts.xsts, { Properties: { SandboxId: 'RETAIL', UserTokens: [xbox.Token] }, RelyingParty: 'rp://api.minecraftservices.com/', TokenType: 'JWT' }, signal)
        const xsts = await body(answer)
        if (!answer.ok) throw XBOX[xsts.XErr] ? new LauncherError(XBOX[xsts.XErr]) : answer.status >= 500 ? down(answer, 'Xbox') : new LauncherError('SIGN_IN_FAILED', `Xbox answered ${answer.status}${xsts.XErr ? `, ${xsts.XErr}` : ''}`)
        const claims = xsts.DisplayClaims?.xui?.[0]
        if (!claims?.uhs) throw new LauncherError('SIGN_IN_FAILED', 'Xbox sent no user')
        answer = await this.post(`${this.hosts.minecraft}/authentication/login_with_xbox`, { identityToken: `XBL3.0 x=${claims.uhs};${xsts.Token}` }, signal)
        const login = await body(answer)
        if (answer.status === 403) throw new LauncherError('NOT_APPROVED', login.errorMessage)
        if (answer.status === 429 || answer.status >= 500) throw down(answer, 'Minecraft')
        if (!answer.ok || !login.access_token) throw new LauncherError('SIGN_IN_FAILED', `Minecraft answered ${answer.status}`)
        const get = way => request(`${this.hosts.minecraft}${way}`, { signal, headers: { authorization: `Bearer ${login.access_token}` } })
        answer = await get('/entitlements/mcstore')
        if (!answer.ok) throw down(answer, 'Minecraft')
        const owns = ((await body(answer)).items ?? []).map(x => x.name)
        if (!owns.some(x => OWNED.has(x))) throw new LauncherError('NOT_OWNED')
        answer = await get('/minecraft/profile')
        if (answer.status === 404) throw new LauncherError('NO_PROFILE')
        if (!answer.ok) throw down(answer, 'Minecraft')
        const { id, name, skins } = await body(answer)
        if (!/^[0-9a-f]{32}$/.test(id ?? '') || !/^\w{1,25}$/.test(name ?? '')) throw new LauncherError('SIGN_IN_FAILED', 'Minecraft sent no player')
        const skin = skins?.find(x => x.state === 'ACTIVE')?.url?.replace(/^http:/, 'https:')
        return { id, name, skin: /^https:\/\/textures\.minecraft\.net\//.test(skin ?? '') ? skin : null, token: login.access_token, expires: Date.now() + login.expires_in * 1000 }
    }
}
/* Bought, or part of a running Game Pass */
const OWNED = new Set(['game_minecraft', 'product_minecraft', 'product_game_pass_pc', 'product_game_pass_ultimate'])
