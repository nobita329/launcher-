/** The little island of an instance. The same drawing code as for the servers in the panel: one seed, always the same island. */
import { makeIsland } from './voxel/scene';
import { Daytime, frameIsland, paintAll, paintStars } from './voxel/render';

export const island = (canvas: HTMLCanvasElement, seed: string, time: Daytime): void => {
    const pen = canvas.getContext('2d');
    if (!pen) return;
    const pixels = canvas.width;
    const model = makeIsland(seed);
    pen.clearRect(0, 0, pixels, pixels);
    if (time === 'night') paintStars(pen, seed, pixels);
    paintAll(pen, model, { time, ...frameIsland(model, pixels) });
};
