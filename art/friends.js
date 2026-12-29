/* Megh and Barkha as still pictures. Only used by tools/art.mjs, not part of the app. */
import { R, U, V, FRONT, PARTS, SOLID, figure, megh, barkha, program, prepared, matrices, pose, mul } from './friends/figure.js'

const one = (x, change = {}, look = {}) => ({ p: [x, 0, 0], sway: 0, yaw: FRONT, squash: 0, hair: 0, blink: 1, gx: 0, gy: 0, ...look, pose: { ...pose(), ...change } })
// two of them side by side, R is the direction to the right on the screen
const at = d => [R[0] * d, R[1] * d, 0]
export const POSES = {
    wait: [{ ...one(0, { rs: .15, hy: .12 }, { gx: .5 }), p: at(-11) }, { ...one(0, { ls: .15, hy: -.12 }, { gx: -.5 }), p: at(11) }],
    five: [{ ...one(0, { ls: 2.5, lo: .35, open: 1, hy: .3 }, { gx: .4 }), p: at(-10) }, { ...one(0, { rs: 2.5, ro: .35, open: 1, hy: -.3 }, { gx: -.4 }), p: at(10) }],
    wave: [{ ...one(0, { rs: 2.75, ro: .45, open: 1 }), p: at(-11) }, { ...one(0, { ls: .1 }), p: at(11) }],
    look: [{ ...one(0, { hx: -.35, hy: .25, rs: .9, ro: -.35 }, { gy: -.8, gx: .6 }), p: at(-11) }, { ...one(0, { hx: -.3, hy: .1, ls: 1.9, lo: -.5 }, { gy: -.7 }), p: at(11) }],
}
export const friends = async (canvas, name, w, h, zoom) => {
    canvas.width = w; canvas.height = h
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true })
    const mesh = { points: [], faces: [] }
    figure(mesh, 0, megh); figure(mesh, PARTS, barkha)
    const solid = program(gl, ...SOLID)
    await prepared(gl, solid)
    gl.useProgram(solid)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.points), gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.faces), gl.STATIC_DRAW)
    let from = 0
    for (const [n, k] of [['p', 3], ['n', 3], ['c', 3], ['m', 1]]) { const l = gl.getAttribLocation(solid, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 40, from * 4); from += k }
    const u = n => gl.getUniformLocation(solid, n)
    gl.uniform3fv(u('R'), R); gl.uniform3fv(u('U'), U); gl.uniform3fv(u('V'), V)
    gl.uniform2f(u('S'), w, h); gl.uniform2f(u('F'), 0, 0)
    gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.uniform4f(u('O'), w / 2, h - 3 * zoom, zoom, 0)
    const two = POSES[name].flatMap(x => matrices(x, 1))
    gl.uniform4fv(u('M'), new Float32Array([...two, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]))
    gl.drawElements(gl.TRIANGLES, mesh.faces.length, gl.UNSIGNED_SHORT, 0)
}
void mul
