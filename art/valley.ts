/** The wide valley of the panel's sign-in page as one still picture. Only used by tools/art.mjs, not part of the app. */
import { createRandom } from './voxel/blocks';
import { DISC, layoutPanorama, paintDisc, paintTerrain, SKY, skyBand } from './voxel/panorama';
import { Daytime, frameIsland, paint } from './voxel/render';
import { makeCloud, makeIsland, makeLandscape } from './voxel/scene';

const run = (work: Generator<void, void, void>) => { while (!work.next().done); };

export const valley = (canvas: HTMLCanvasElement, seed: string, time: Daytime, width: number, height: number, ratio: number, shift = 0): void => {
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const pen = canvas.getContext('2d')!;
    const model = makeLandscape(seed);
    const layout = layoutPanorama(model, height, ratio);
    const h = layout.horizon;
    pen.scale(ratio, ratio);
    pen.imageSmoothingEnabled = false;
    for (let i = 0; i < 14; i++) { pen.fillStyle = skyBand(time, i); pen.fillRect(0, Math.floor((i / 14) * h), width, height); }
    if (time === 'night') {
        const r = createRandom(`sky:${seed}`);
        for (let i = 0; i < 110; i++) {
            const size = r.chance(0.2) ? 3 : 2;
            pen.fillStyle = r.chance(0.2) ? '#ffe2aa' : '#bcd0f5';
            pen.globalAlpha = 0.35 + r.next() * 0.55;
            pen.fillRect(Math.round(r.next() * width), Math.round(Math.pow(r.next(), 1.3) * h * 0.85), size, size);
        }
        pen.globalAlpha = 1;
    }
    const sheet = (w: number, hh = w) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(hh); return c; };
    const disc = sheet(DISC);
    paintDisc(disc.getContext('2d')!, time);
    const cell = Math.max(3, Math.min(10, Math.round(h / 46)));
    pen.drawImage(disc, Math.round(width * 0.46), Math.round(h * 0.16), DISC * cell, DISC * cell);
    const floater = (subject: ReturnType<typeof makeIsland>, x: number, y: number, size: number, haze: number, color: [number, number, number]) => {
        const c = sheet(size * ratio);
        run(paint(c.getContext('2d')!, subject, { time, ...frameIsland(subject, c.width), haze: { color, amount: () => haze } }));
        pen.drawImage(c, x, y, size, size);
    };
    const white: [number, number, number] = time === 'day' ? [255, 255, 255] : SKY[time].horizon;
    [[0.13, 0.02, 150], [0.62, 0.2, 110], [0.86, -0.02, 180], [0.33, 0.34, 90], [0.72, 0.42, 80]].forEach(([x, y, size], i) =>
        floater(makeCloud(`${seed}:${i}`), x * width, y * h, size, time === 'day' ? 0.35 : 0.72, white));
    const large = Math.round(Math.min(width * 0.2, h * 0.52));
    floater(makeIsland(`${seed}:one`, { biome: 'meadow' }), width * 0.04, h * 0.2, large, 0.14, SKY[time].horizon);
    floater(makeIsland(`${seed}:two`, { biome: 'ruins' }), width * 0.79, h * 0.3, Math.round(large * 0.7), 0.28, SKY[time].horizon);
    const ground = sheet(layout.period * ratio, layout.height * ratio);
    run(paintTerrain(ground.getContext('2d')!, model, time, layout, ratio));
    for (let x = -shift; x < width; x += layout.period) pen.drawImage(ground, x, layout.top, ground.width / ratio, ground.height / ratio);
};
