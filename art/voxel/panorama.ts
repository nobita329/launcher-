/** Layout and painting of the parts of the wide landscape: sky, skyline, sun, moon and terrain. */
import { blockAt, createRandom, isLiquid, K, Rgb, VoxelModel } from './blocks';
import { Daytime, isOpen, paint, Pen } from './render';

/** Sky colours from the top to the horizon; the horizon is also the colour of distant air. */
export const SKY: Record<Daytime, { top: Rgb; horizon: Rgb }> = {
    day: { top: [122, 184, 226], horizon: [214, 234, 243] },
    night: { top: [12, 16, 30], horizon: [40, 54, 88] },
};

const SKY_BANDS = 14;

/** The CSS colour of one of the flat sky bands, 0 at the top. */
export const skyBand = (time: Daytime, index: number, bands = SKY_BANDS): string => {
    const { top, horizon } = SKY[time];
    const t = Math.pow(index / (bands - 1), 1.15);

    return `rgb(${top.map((c, i) => Math.round(c + (horizon[i] - c) * t)).join(',')})`;
};

/** A CSS background made of flat bands with hard edges, ending at the horizon. */
export const skyBackground = (time: Daytime, horizonPercent: number): string => {
    const stops: string[] = [];
    for (let i = 0; i < SKY_BANDS; i++) {
        const from = ((i / SKY_BANDS) * horizonPercent).toFixed(2);
        const to = i === SKY_BANDS - 1 ? '100' : (((i + 1) / SKY_BANDS) * horizonPercent).toFixed(2);
        stops.push(`${skyBand(time, i)} ${from}% ${to}%`);
    }

    return `linear-gradient(to bottom, ${stops.join(', ')})`;
};

/** Sizes of a landscape in CSS pixels. */
export interface PanoramaLayout {
    /** Half a block width. */
    unit: number;
    /** Width of one repeat. */
    period: number;
    /** Distance from the top of the box to the top edge of the terrain picture. */
    top: number;
    /** Height of the terrain picture. */
    height: number;
    /** Where the plain's far edge meets the sky, from the top of the box. */
    horizon: number;
}

/** Empty space above the far edge of the ground for mountains, in blocks. */
const HEADROOM = 30;

/** Chooses the block size and the crop for a box of the given height. `ratio` is the device pixel ratio. */
export const layoutPanorama = (model: VoxelModel, boxHeight: number, ratio: number): PanoramaLayout => {
    const rows = model.deep / 2;
    // Tall boxes show the whole valley; low ones keep the block size readable and crop the front.
    const ideal = Math.max(4.5, Math.min(8, (boxHeight * 0.57) / (rows - 4)));
    const unit = Math.round(ideal * ratio * 4) / 4 / ratio;
    const ground = (rows - 4) * unit;
    const horizon = Math.max(boxHeight - ground, boxHeight * 0.4);
    const top = horizon - HEADROOM * unit;

    return { unit, period: model.across * 2 * unit, top, height: boxHeight - top, horizon };
};

/** Paints one repeat of the terrain at the left edge of the canvas, spread over many steps. */
export const paintTerrain = (
    pen: Pen,
    model: VoxelModel,
    time: Daytime,
    layout: PanoramaLayout,
    ratio: number
): Generator<void, void, void> => {
    const unit = layout.unit * ratio;

    return paint(pen, model, {
        time,
        unit,
        originX: unit,
        originY: Math.round((HEADROOM + 5) * unit),
        haze: {
            color: SKY[time].horizon,
            // In steps, so that the air thickens block row by block row.
            amount: (row) => Math.round(Math.pow(Math.max(0, 1 - row / (model.deep * 0.62)), 1.4) * 0.8 * 16) / 16,
        },
    });
};

/** Positions of open water in CSS pixels inside one repeat of the terrain, for glints. */
export const waterSpots = (
    model: VoxelModel,
    layout: PanoramaLayout,
    seed: string,
    count: number
): [number, number][] => {
    const all: [number, number][] = [];
    for (let v = 0; v < model.deep; v++) {
        for (let c = 0; c < model.across; c++) {
            const u = c * 2 + (v & 1);
            const x = (u + v) / 2;
            const y = (v - u) / 2;
            for (let z = 0; z < 8; z++) {
                if (blockAt(model, x, y, z) !== K.water || isLiquid(blockAt(model, x, y, z + 1))) continue;
                if (isOpen(model, x, y, z))
                    all.push([(u + 1) * layout.unit, (HEADROOM + 5 + v / 2 + 0.5 - z - 0.84) * layout.unit]);
            }
        }
    }
    const r = createRandom(`glints:${seed}`);
    const picked: [number, number][] = [];
    for (let i = 0; i < count && all.length; i++) picked.push(all.splice(Math.floor(r.next() * all.length), 1)[0]);

    return picked;
};

/** Position of a block inside the terrain picture, in CSS pixels, folded into the first repeat. */
export const project = (layout: PanoramaLayout, x: number, y: number, z: number): [number, number] => {
    const left = (x - y + 1) * layout.unit;

    return [((left % layout.period) + layout.period) % layout.period, (HEADROOM + 5 + (x + y) / 2 - z) * layout.unit];
};

/** Side of the sun and moon pictures in cells. */
export const DISC = 17;

/** Paints a blocky sun or moon, `DISC` by `DISC` cells of one pixel, to be scaled up without smoothing. */
export const paintDisc = (pen: Pen, time: Daytime): void => {
    const c = (DISC - 1) / 2;
    for (let y = 0; y < DISC; y++) {
        for (let x = 0; x < DISC; x++) {
            const d = Math.hypot(x - c, y - c);
            if (time === 'day') {
                if (d < 5) pen.fillStyle = d < 3.7 ? 'rgb(255,246,214)' : 'rgb(255,226,142)';
                else if (d < 6.7) pen.fillStyle = 'rgba(255,244,206,0.42)';
                else if (d < 8.6) pen.fillStyle = 'rgba(255,248,222,0.2)';
                else continue;
            } else {
                const bite = Math.hypot(x - c - 2.6, y - c + 1.8);
                if (d < 5.2 && bite >= 4.4) pen.fillStyle = d > 4.2 ? 'rgb(206,216,240)' : 'rgb(238,242,252)';
                else if (d < 5.2) pen.fillStyle = 'rgba(120,140,190,0.16)';
                else continue;
            }
            pen.fillRect(x, y, 1, 1);
        }
    }
};
