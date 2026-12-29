import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { answer, once, world } from './world.js'

const code = expected => error => { assert.equal(error.code, expected); return true }

test('browser: the whole way from Microsoft to the player', async t => {
    const w = await world(); t.after(w.close)
    await w.launcher.signIn('browser')
    const { account } = w.launcher.state()
    assert.deepEqual(account, { name: 'Tester', skin: 'https://textures.minecraft.net/texture/abc', offline: false })
    const url = new URL(w.seen.opened[0]).searchParams
    assert.equal(url.get('scope'), 'XboxLive.signin offline_access'); assert.equal(url.get('code_challenge_method'), 'S256')
    assert.match(url.get('redirect_uri'), /^http:\/\/localhost:\d+$/)
    const token = new URLSearchParams(w.asked.find(x => x.path === '/ms/token').body)
    assert.equal(token.get('code'), 'the-code'); assert.ok(token.get('code_verifier').length >= 43); assert.equal(token.get('client_secret'), null)
    assert.equal(JSON.parse(w.asked.find(x => x.path === '/xbox').body).Properties.RpsTicket, 'd=ms-key')
    assert.equal(JSON.parse(w.asked.find(x => x.path === '/mc/authentication/login_with_xbox').body).identityToken, 'XBL3.0 x=hash;xsts-key')
    assert.equal(w.asked.find(x => x.path === '/mc/minecraft/profile').headers.authorization, `Bearer ${w.key}`)
    // the page in the browser answered, the keys are neither in the state nor readable in the file
    assert.equal(w.seen.page.status, 200)
    assert.ok(!JSON.stringify(w.launcher.state()).includes(w.key))
    assert.ok(!(await readFile(join(w.home, 'home', 'account.json'), 'utf8')).includes(w.key))
    // and the next start of the launcher still knows the player
    assert.equal((await w.make()).state().account.name, 'Tester')
})
test('code: waits until the player has typed it in', async t => {
    const w = await world(); t.after(w.close)
    let waits = 2
    w.rules.push((url, body, r) => { if (url.pathname !== '/ms/token' || waits-- <= 0) return false; r.statusCode = 400; r.end('{"error":"authorization_pending"}'); return true })
    const done = w.launcher.signIn('code')
    while (w.launcher.state().signIn?.step !== 'code') await once(w.launcher, 'state')
    assert.equal(w.launcher.state().signIn.code, 'ABCD-EFGH')
    w.launcher.openCodePage(); assert.equal(w.seen.copied, 'ABCD-EFGH')
    await done
    assert.equal(w.launcher.state().account.name, 'Tester')
})
test('a wrong state in the browser is not accepted', async t => {
    const w = await world({ browser: async go => { await go({ code: 'evil', state: 'wrong' }); await go({ code: 'the-code' }) } }); t.after(w.close)
    await w.launcher.signIn('browser')
    const codes = w.asked.filter(x => x.path === '/ms/token').map(x => new URLSearchParams(x.body).get('code'))
    assert.deepEqual(codes, ['the-code'])
})
const REFUSED = [
    ['refused at Microsoft', { browser: go => go({ error: 'access_denied' }) }, null, 'SIGN_IN_REFUSED'],
    ['unknown application', {}, answer('/ms/token', 400, { error: 'unauthorized_client', error_description: "AADSTS700016: Application with identifier 'x' was not found in the directory" }), 'CLIENT_ID_UNKNOWN'],
    ['application without public client', {}, answer('/ms/token', 401, { error: 'invalid_client', error_description: 'AADSTS7000218: The request body must contain client_secret' }), 'CLIENT_ID_SETUP'],
    ['no Xbox profile', {}, answer('/xsts', 401, { XErr: 2148916233 }), 'XBOX_NONE'], ['country', {}, answer('/xsts', 401, { XErr: 2148916235 }), 'XBOX_COUNTRY'],
    ['child', {}, answer('/xsts', 401, { XErr: 2148916238 }), 'XBOX_CHILD'], ['banned', {}, answer('/xsts', 401, { XErr: 2148916227 }), 'XBOX_BANNED'],
    ['not approved by Mojang', {}, answer('/mc/authentication/login_with_xbox', 403, { errorMessage: 'Invalid app registration, see https://aka.ms/AppRegInfo for more information' }), 'NOT_APPROVED'],
    ['game not bought', {}, answer('/mc/entitlements/mcstore', 200, { items: [] }), 'NOT_OWNED'], ['only Bedrock', {}, answer('/mc/entitlements/mcstore', 200, { items: [{ name: 'game_minecraft_bedrock' }] }), 'NOT_OWNED'],
    ['no player name', {}, answer('/mc/minecraft/profile', 404, { error: 'NOT_FOUND' }), 'NO_PROFILE'], ['Minecraft down', {}, answer('/mc/authentication/login_with_xbox', 503, ''), 'SERVER_DOWN'],
]
for (const [name, change, rule, expected] of REFUSED) test(`refused: ${name}`, async t => {
    const w = await world(change); t.after(w.close)
    if (rule) w.rules.push(rule)
    await assert.rejects(w.launcher.signIn('browser'), code(expected))
    assert.equal(w.launcher.state().account, null); assert.equal(w.launcher.state().signIn, null)
})
test('cancel, missing and wrong application ID', async t => {
    const w = await world({ browser: () => {} }); t.after(w.close)
    const waiting = assert.rejects(w.launcher.signIn('browser'), code('CANCELLED'))
    await new Promise(go => setTimeout(go, 30)); w.launcher.cancelSignIn(); await waiting
    w.launcher.config.clientId = ''
    await assert.rejects(w.launcher.signIn(), code('NO_CLIENT_ID'))
    await assert.rejects(w.launcher.setClientId('abc'), code('BAD_CLIENT_ID'))
    await w.launcher.setClientId(' 11111111-2222-3333-4444-555555555555 '); assert.equal(w.launcher.state().app.clientId, true)
    // a wrong one can be corrected
    await w.launcher.setClientId(null); assert.equal(w.launcher.state().app.clientId, false)
})
test('no safe place for the keys: signed in, but nothing kept', async t => {
    const w = await world({ safe: false }); t.after(w.close)
    await w.launcher.signIn('browser')
    assert.equal(w.launcher.state().account.name, 'Tester'); assert.equal(w.seen.problems[0].code, 'KEYS_UNSAFE')
    assert.equal((await w.make()).state().account, null)
})
test('an old key is renewed, and a refused one signs out', async t => {
    const w = await world(); t.after(w.close)
    await w.launcher.signIn('browser')
    w.launcher.account.expires = Date.now()
    await w.launcher.ready()
    assert.equal(new URLSearchParams(w.asked.filter(x => x.path === '/ms/token').at(-1).body).get('grant_type'), 'refresh_token')
    w.launcher.account.expires = 0
    w.rules.push(answer('/ms/token', 400, { error: 'invalid_grant', error_description: 'AADSTS70000' }))
    await assert.rejects(w.launcher.ready(), code('SIGN_IN_AGAIN'))
    assert.equal(w.launcher.state().account, null)
})
