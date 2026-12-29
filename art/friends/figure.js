/* Megh and Barkha, the two friends of Radhey Host: how they are built, how they are drawn, and the soft parts of their
   movement. They are our own figures. roam.js walks them over every page, friends.js of RadheyPages puts them on the rack. */

// The view is the one of the rack: from the front, a little from the left and from above
export const [A, E] = [35 * Math.PI / 180, 12.1 * Math.PI / 180]
export const R = [Math.cos(A), -Math.sin(A), 0]
export const U = [Math.sin(A) * Math.sin(E), Math.cos(A) * Math.sin(E), Math.cos(E)]
export const V = [-Math.sin(A) * Math.cos(E), -Math.cos(A) * Math.cos(E), Math.sin(E)]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

// Small 3 x 4 matrices, three rows
export const move = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]
export const size = (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0]
export const turnX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0] }
export const turnY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0] }
export const turnZ = a => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0] }
export const mul = (...all) => all.reduce((a, b) => {
    const m = []
    for (let i = 0; i < 12; i += 4) for (let j = 0; j < 4; j++) m.push(a[i] * b[j] + a[i + 1] * b[4 + j] + a[i + 2] * b[8 + j] + (j === 3 ? a[i + 3] : 0))
    return m
})

/* A box with round edges, added to the list of corners. part: which matrix moves it */
export const linear = hex => [16, 8, 0].map(shift => (((parseInt(hex, 16) >> shift) & 255) / 255) ** 2.2)
export const blob = (out, part, x, y, z, w, d, h, r, hex) => {
    const lo = [x, y, z]
    const hi = [x + w, y + d, z + h]
    const color = linear(hex)
    r = Math.min(r, w / 2, d / 2, h / 2)
    const cuts = [0, 1, 2].map(k => r ? [lo[k], lo[k] + r * .3, lo[k] + r, hi[k] - r, hi[k] - r * .3, hi[k]] : [lo[k], hi[k]])
    const many = cuts[0].length
    for (let k = 0; k < 3; k++) for (const end of [0, 1]) {
        const [a, b] = [(k + 1) % 3, (k + 2) % 3]
        const first = out.points.length / 10
        for (let i = 0; i < many; i++) for (let j = 0; j < many; j++) {
            const p = []
            p[k] = end ? hi[k] : lo[k]
            p[a] = cuts[a][i]
            p[b] = cuts[b][j]
            const core = p.map((v, q) => Math.min(hi[q] - r, Math.max(lo[q] + r, v)))
            const n = p.map((v, q) => v - core[q])
            const long = Math.hypot(...n) || 1
            out.points.push(...core.map((v, q) => v + n[q] / long * r), ...n.map(v => v / long), ...color, part)
            if (i < many - 1 && j < many - 1) { const c = first + i * many + j; out.faces.push(c, c + many, c + 1, c + 1, c + many, c + many + 1) }
        }
    }
}

export const [BODY, HEAD, RIGHT, LEFT, LEG_R, LEG_L, EYES, SMILE, OPEN, HAIR] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
export const PARTS = 10

/* The figures. They look to -y, "right" is their own right hand */
export const figure = (out, first, look) => {
    const add = (part, ...box) => blob(out, first + part, ...box)
    for (const leg of [LEG_R, LEG_L]) {
        add(leg, -2, -2.3, -5.4, 4, 4.6, 6.4, 1.4, look.trousers)
        add(leg, -2.2, -3.4, -5.6, 4.4, 6, 2.6, 1.1, 'f2f3f6')
    }
    for (const arm of [RIGHT, LEFT]) {
        add(arm, -1.8, -1.9, -7, 3.6, 3.8, 8.6, 1.7, look.top)
        add(arm, -2, -2.1, -7.4, 4, 4.2, 1.7, .8, look.dark)
        add(arm, -1.7, -1.8, -10, 3.4, 3.6, 3.6, 1.5, look.skin)
    }
    add(BODY, -4.8, -3.2, 4.6, 9.6, 6.4, 9.6, 2, look.top)
    add(BODY, -5, -3.4, 4.4, 10, 6.8, 1.9, .9, look.dark)
    add(BODY, -4.6, .6, 12, 9.2, 4, 3.4, 1.6, look.dark)
    add(HEAD, -6.5, -5.5, 0, 13, 11, 12, 3.3, look.skin)
    add(HEAD, -.7, -6, 3.5, 1.4, 1, 1.2, .5, look.blush)
    for (const side of [-1, 1]) {
        add(HEAD, side * 4.5 - 1.1, -5.75, 2.5, 2.2, .7, 1.1, .35, look.blush)
        add(EYES, side * 2.8 - 1, -.35, -1.6, 2, .8, 3.3, .8, '1b1d26')
        add(EYES, side * 2.8 - .75, -.55, .35, .8, .6, .9, .3, 'ffffff')
        add(SMILE, side * 1.25 - .35, -.3, .15, .7, .5, .75, .25, '6b2f2b')
    }
    add(SMILE, -1.3, -.3, -.2, 2.6, .5, .6, .25, '6b2f2b')
    add(OPEN, -1.5, -.35, -1.2, 3, .6, 2.4, .9, '6b2f2b')
    add(OPEN, -.9, -.5, -1.1, 1.8, .5, .9, .3, 'e98079')
    look.draw(add)
}
export const megh = {   // his hair is a cloud, and he wears the headset of the support team
    skin: 'c68a63', blush: 'd97b62', top: '3f8fd6', dark: '2f74b4', trousers: '2b3346',
    draw(add) {
        const cloud = 'eef1f7'
        add(HEAD, -7, -3.6, 8, 14, 10, 5.4, 2.6, cloud)
        add(HEAD, -7.1, 1.4, 1.4, 14.2, 5.2, 9.6, 2.6, cloud)
        add(HAIR, -7.8, -6.6, -3.4, 6.4, 6.4, 5.4, 2.6, cloud)
        add(HAIR, -2.9, -7.3, -2.2, 7, 7.2, 6, 2.9, cloud)
        add(HAIR, 2.8, -6.4, -3.2, 5.2, 6.2, 5, 2.4, cloud)
        add(HAIR, -5.2, -1.6, -.4, 7.4, 7, 5.6, 2.8, 'dfe4ee')
        add(HAIR, .4, -1, -.8, 6.4, 6.4, 5, 2.5, 'dfe4ee')
        for (const side of [-1, 1]) {
            add(HEAD, side * 7.9 - 1.3, -2.6, 2.6, 2.6, 5.2, 5.6, 1.2, '1d1f26')
            add(HEAD, side * 9 - .4, -1.4, 3.9, .8, 2.8, 3, .4, 'f2f3f6')
            add(HEAD, side * 7.7 - .8, -.9, 7, 1.6, 1.8, 7.4, .7, '1d1f26')
        }
        add(HEAD, -8, -.9, 13.4, 16, 1.8, 1.9, .8, '1d1f26')
        add(HEAD, 7.3, -7.4, 2.2, 1, 6, 1, .45, '1d1f26')
        add(HEAD, 5, -7.9, 1.9, 3, 1.5, 1.5, .7, '1d1f26')
        for (const [x, z, w, h] of [[-2.8, 8.2, 5.6, 1.8], [-1.9, 9.2, 2.5, 1.9], [.1, 9, 2, 1.5]]) add(BODY, x, -3.7, z, w, .9, h, .45, 'ffffff')
    },
}
export const barkha = {   // her bun is a drop of rain
    skin: 'd9a07a', blush: 'e58a75', top: 'ef6f51', dark: 'cf5539', trousers: '3b4a73',
    draw(add) {
        const hair = '2f3f73'
        add(HEAD, -7, -3.8, 8.4, 14, 10.2, 4.8, 2.4, hair)
        add(HEAD, -7.2, 1.2, -2.6, 14.4, 5.4, 14, 2.6, hair)
        add(HEAD, -7.4, -4.6, .6, 2.6, 8.4, 10, 1.2, hair)
        add(HEAD, 4.8, -4.6, .6, 2.6, 8.4, 10, 1.2, hair)
        add(HEAD, -7, -6.6, 8.6, 8.8, 4.4, 4.2, 1.9, hair)
        add(HEAD, .8, -6.5, 9.5, 6.3, 4.2, 3.3, 1.5, hair)
        add(HAIR, -3.3, -2.4, .6, 6.6, 6.6, 5.6, 2.8, '3a4d8c')
        add(HAIR, -2, -1.1, 5, 4, 4, 3.4, 1.8, '3a4d8c')
        add(HAIR, -.9, 0, 7.6, 1.8, 1.8, 2.3, .9, '3a4d8c')
        add(HAIR, -2.6, -1.9, -.2, 5.2, 5.4, 1.3, .6, '7fd3f4')
        add(HEAD, 4.1, -7.1, 9.6, 1.8, .9, 1.8, .6, '7fd3f4')
        add(BODY, -1.3, -3.7, 7.8, 2.6, .9, 2.7, .7, 'ffffff')
        add(BODY, -.6, -3.65, 10, 1.2, .8, 1.6, .5, 'ffffff')
    },
}

export const FRONT = -A                       // the turn with which somebody looks at the visitor
export const near = (a, b, k) => a + (b - a) * k
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

export const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * clamp(k, 0, 1)

export const shader = (gl, type, text) => { const one = gl.createShader(type); gl.shaderSource(one, text); gl.compileShader(one); return one }
export const program = (gl, vertex, fragment) => {
    const one = gl.createProgram()
    gl.attachShader(one, shader(gl, gl.VERTEX_SHADER, vertex))
    gl.attachShader(one, shader(gl, gl.FRAGMENT_SHADER, fragment))
    gl.linkProgram(one)
    return one
}
/* The graphics chip needs a moment to make its programs ready. Asking for them too early would stop the whole page */
export const prepared = async (gl, ...programs) => {
    const side = gl.getExtension('KHR_parallel_shader_compile')
    if (side) while (!gl.isContextLost() && programs.some(one => !gl.getProgramParameter(one, side.COMPLETION_STATUS_KHR))) await new Promise(go => setTimeout(go, 40))
    if (gl.isContextLost()) return false
    for (const one of programs) if (!gl.getProgramParameter(one, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(one) || 'WebGL')
    return true
}
export const PLACE = 'uniform vec4 O;uniform vec2 S;uniform vec3 R,U,V;vec4 place(vec3 w,float f){vec2 p=vec2(O.x+dot(w,R)*O.z,O.y-dot(w,U)*O.z);return vec4(p.x/S.x*2.-1.,1.-p.y/S.y*2.,-dot(w,V)/4000.-f,1.);}'
// Colours and light like the pictures of the rack. M: the matrices of both figures and one more, F: brings a figure to the front
export const SOLID = [`attribute vec3 p,n,c;attribute float m;uniform vec4 M[${(PARTS * 2 + 1) * 3}];uniform vec2 F;varying vec3 N,C;${PLACE}void main(){int i=int(m)*3;vec4 h=vec4(p,1.),k=vec4(n,0.);N=vec3(dot(M[i],k),dot(M[i+1],k),dot(M[i+2],k));C=c;gl_Position=place(vec3(dot(M[i],h),dot(M[i+1],h),dot(M[i+2],h)),m<${PARTS}.?F.x:m<${PARTS * 2}.?F.y:0.);}`,
    'precision mediump float;varying vec3 N,C;void main(){vec3 n=normalize(N);float s=max(dot(n,vec3(.249,-.705,.663)),0.)*1.38;float a=n.z>0.?mix(.47,.8,n.z):mix(.47,.2,-n.z);vec3 c=C*(s*vec3(1.,.985,.955)+a*vec3(.98,1.,1.05));vec3 t=.7+.3*(1.-exp(-(c-.7)/.3));c=mix(c,t,step(.7,c));gl_FragColor=vec4(pow(c,vec3(1./2.2)),1.);}']

/* the matrices of all parts of one figure. q: size, one.p: where the feet are, one.pivot: height it turns around when it sways */
export const matrices = (one, q) => {
    const p = one.pose
    const hold = one.pivot ?? 24
    const root = mul(move(...one.p), turnZ(FRONT), move(0, 0, hold * q), turnY(one.sway), move(0, 0, -hold * q), turnZ(one.yaw - FRONT), size(q * (1 - one.squash * .5), q * (1 - one.squash * .5), q * (1 + one.squash)), move(0, 0, p.hop > 0 ? p.hop : 0), turnX(p.lean))
    const low = Math.min(0, p.hop)
    const body = mul(root, move(0, 0, low))
    const head = mul(body, move(0, 0, 13.4), turnZ(p.hy), turnX(-p.hx), turnY(p.hz))
    const shut = one.blink < 0 ? .12 : 1
    const all = []
    all[BODY] = body
    all[HEAD] = head
    all[RIGHT] = mul(body, move(-5.3, 0, 12.4), turnX(-p.rs), turnY(p.ro))
    all[LEFT] = mul(body, move(5.3, 0, 12.4), turnX(-p.ls), turnY(-p.lo))
    all[LEG_R] = mul(root, move(-2.4, 0, 5.4), turnX(-p.rl), size(1, 1, 1 + low * .15))
    all[LEG_L] = mul(root, move(2.4, 0, 5.4), turnX(-p.ll), size(1, 1, 1 + low * .15))
    all[EYES] = mul(head, move(one.gx * .85, -5.6, 5.9 + one.gy * .55), size(1, 1, shut * (1 + p.open * .12)))
    all[SMILE] = mul(head, move(0, -5.6, 2.2), size(p.open > .5 ? 0 : 1))
    all[OPEN] = mul(head, move(0, -5.6, 2.2), size(p.open > .5 ? 1 : 0))
    all[HAIR] = mul(head, move(0, 0, 11.6), turnY(-one.sway * .35), size(1 - one.hair * .4, 1 - one.hair * .4, 1 + one.hair))
    return all.flat()
}

/* a figure at rest */
export const pose = () => ({ rs: 0, ro: .12, ls: 0, lo: .12, rl: 0, ll: 0, lean: 0, hy: 0, hx: 0, hz: 0, open: 0, hop: 0 })

/* squeezed when it lands, the hair follows a little later, and the eyes blink */
export const soften = (one, dt) => {
    one.bounce += (-one.squash * 420 - one.bounce * 15) * dt
    one.squash = clamp(one.squash + one.bounce * dt, -.34, .2)
    one.hairs += (-(one.hair - one.squash * 1.4) * 260 - one.hairs * 9) * dt
    one.hair = clamp(one.hair + one.hairs * dt, -.4, .4)
    one.blink -= dt
    if (one.blink < -.13) one.blink = 1.6 + Math.random() * 3.4
}
