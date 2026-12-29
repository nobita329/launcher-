/**
 * Draws voxel models on a 2D canvas in a 2:1 isometric projection. Every visible block face gets its own flat
 * colour from one light model: ambient light, one sun or moon with blocky cast shadows, contact shading and, at
 * night, coloured light that falls off block by block around windows, lanterns, lava and crystals.
 */
import { blockAt, cellNoise, createRandom, isLiquid, isSolid, K, Palette, Rgb, VoxelModel } from './blocks';

/** The two times of day; they belong to the light and the dark theme. */
export type Daytime = 'day' | 'night';

/** How a model is placed and lit. All lengths are device pixels. */
export interface PaintOptions {
    time: Daytime;
    /** Offline look: hardly any colour, no lights. */
    dim?: boolean;
    /** Half the width of a block on screen. A block is `2 * unit` wide and `2 * unit` high. */
    unit: number;
    /** Screen position of the model's origin corner at height 0. */
    originX: number;
    originY: number;
    /** Air between the viewer and a row (`x + y`): colour and amount from 0 to 1. */
    haze?: { color: Rgb; amount: (row: number) => number };
}

/** A 2D context, of a visible or an offscreen canvas. */
export type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

interface Mood {
    ambient: Rgb;
    sun: Rgb;
    /** Ambient strength on the top, left and right face. */
    faces: Rgb;
}

const MOODS: Record<Daytime, Mood> = {
    day: { ambient: [0.66, 0.71, 0.84], sun: [0.43, 0.38, 0.23], faces: [1, 0.88, 0.8] },
    night: { ambient: [0.3, 0.38, 0.58], sun: [0.22, 0.27, 0.34], faces: [1, 0.88, 0.72] },
};

/** Direction towards the sun or moon: high, over the viewer's left shoulder. */
const SUN: Rgb = [-0.38, 0.55, 0.74];
const SUN_ON: Rgb = [1, 0.62, 0];

const GLASS_DAY: Rgb = [120, 178, 204];
const GLASS_OFF: Rgb = [66, 76, 98];
const GLOW: Rgb = [255, 206, 112];
const WARM: Rgb = [1.25, 0.82, 0.38];
const HOT: Rgb = [1.35, 0.55, 0.2];

const LAMP_LIMIT = 0.68;

const TOP = 0;
const LEFT = 1;
const RIGHT = 2;
type Face = 0 | 1 | 2;

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
];
const scale = (a: Rgb, t: number): Rgb => [a[0] * t, a[1] * t, a[2] * t];

interface Material {
    top: Rgb;
    side: Rgb;
    /** Colour variation between blocks, 0 to 1. */
    grain: number;
}

const materials = (p: Palette, time: Daytime): Material[] => {
    const list: Material[] = [];
    const add = (kind: number, top: Rgb, side: Rgb = top, grain = 0.06) => (list[kind] = { top, side, grain });
    add(K.grass, p.grass, p.dirt, 0.08);
    add(K.dirt, p.dirt, p.dirt, 0.1);
    add(K.stone, p.stone, p.stone, 0.1);
    add(K.deep, p.deep, p.deep, 0.1);
    add(K.sand, p.sand, scale(p.sand, 0.95), 0.05);
    add(K.sandstone, [232, 196, 134], [226, 186, 122], 0.08);
    add(K.snow, [244, 249, 255], [226, 236, 250], 0.02);
    add(K.log, scale(p.log, 1.2), p.log, 0.08);
    add(K.planks, [201, 152, 100], [180, 131, 84], 0.08);
    add(K.wall, p.wall, p.wall, 0.04);
    add(K.roof, p.roof, scale(p.roof, 0.95), 0.09);
    add(K.leaves, p.leaves, scale(p.leaves, 0.96), 0.1);
    add(K.leavesAlt, p.leavesAlt, scale(p.leavesAlt, 0.96), 0.08);
    add(K.bloom, [246, 170, 194], [240, 158, 186], 0.07);
    add(K.basalt, [98, 92, 108], [84, 78, 94], 0.12);
    add(K.clayA, [214, 112, 70], [204, 100, 62], 0.05);
    add(K.clayB, [232, 154, 96], [226, 144, 86], 0.05);
    add(K.clayC, [240, 200, 148], [236, 192, 138], 0.05);
    add(K.clayD, [168, 76, 62], [158, 68, 56], 0.05);
    add(K.cap, p.cap, scale(p.cap, 0.96), 0.06);
    add(K.capSpot, [250, 238, 220], [244, 228, 208], 0.03);
    add(K.stem, [240, 226, 204], [236, 220, 196], 0.05);
    add(K.path, [214, 186, 140], p.dirt, 0.1);
    add(K.brick, [176, 180, 194], [162, 166, 182], 0.13);
    add(K.moss, [122, 164, 104], [126, 150, 118], 0.12);
    add(K.ore, p.stone, p.stone, 0.06);
    add(K.window, p.wall, p.wall, 0);
    add(K.brickWindow, [176, 180, 194], [162, 166, 182], 0.05);
    add(K.trimWindow, [226, 236, 250], [226, 236, 250], 0);
    add(K.door, p.wall, p.wall, 0);
    add(K.trim, scale(p.trim, 1.1), p.trim, 0.06);
    add(K.soil, [122, 82, 58], p.dirt, 0.1);
    add(K.beacon, [255, 226, 150], [255, 214, 124], 0);
    add(K.ember, [98, 92, 108], [84, 78, 94], 0.1);
    add(K.ice, [176, 222, 244], [150, 204, 236], 0.05);
    // Moonlight is blue already, so water loses some of its own colour at night.
    const water = time === 'night' ? scale(mix(p.water, [112, 136, 150], 0.5), 0.86) : p.water;
    add(K.water, water, scale(water, 0.96), 0.07);
    add(K.fall, mix(water, [255, 255, 255], 0.4), mix(water, [255, 255, 255], 0.28), 0.1);
    add(K.lava, [255, 150, 48], [250, 118, 36], 0.14);
    add(K.lavaFall, [255, 150, 48], [250, 118, 36], 0.14);
    add(K.snowLayer, [246, 250, 255], [228, 238, 252], 0.02);
    add(K.roofSlab, scale(p.roof, 1.05), scale(p.roof, 0.9), 0.06);
    add(K.trunk, scale(p.log, 1.25), scale(p.log, 1.1), 0.14);

    return list;
};

/** One light source of a model. */
interface Lamp {
    x: number;
    y: number;
    z: number;
    reach: number;
    color: Rgb;
}

const lampFor = (kind: number, p: Palette, time: Daytime): { reach: number; color: Rgb } | undefined => {
    const molten = kind === K.lava || kind === K.lavaFall;
    if (time === 'day') return molten ? { reach: 2.6, color: scale(HOT, 0.25) } : undefined;
    if (molten) return { reach: 3.6, color: scale(HOT, 0.45) };
    if (kind === K.lantern) return { reach: 5, color: WARM };
    if (kind === K.campfire) return { reach: 5.5, color: HOT };
    if (kind === K.beacon) return { reach: 5, color: WARM };
    if (kind === K.window || kind === K.brickWindow || kind === K.trimWindow)
        return { reach: 3.6, color: scale(WARM, 0.8) };
    if (kind === K.crystal || kind === K.crystalSmall) return { reach: 3.4, color: scale(p.crystal, 0.5 / 255) };
    if (kind === K.glowcap) return { reach: 2.6, color: scale(p.flower, 0.75 / 255) };

    return undefined;
};

/** The columns of a model from the back to the front; strips wrap around, so their first columns come twice. */
const columnsOfRow = (model: VoxelModel, row: number, spare = 1): [number, number][] => {
    const list: [number, number][] = [];
    if (model.shape === 'island') {
        for (let x = Math.max(0, row - model.across + 1); x <= Math.min(row, model.across - 1); x++)
            list.push([x, row - x]);

        return list;
    }
    for (let c = -spare; c < model.across + spare; c++) {
        const u = c * 2 + (row & 1);
        list.push([(u + row) / 2, (row - u) / 2]);
    }

    return list;
};

/**
 * Paints a model row by row, from back to front. It is a generator that yields after every row so a caller can
 * spread the work over several frames; run it to the end to get the whole picture.
 */
export function* paint(pen: Pen, model: VoxelModel, options: PaintOptions): Generator<void, void, void> {
    const { time, dim = false, unit, originX, originY, haze } = options;
    const night = time === 'night';
    const mood = MOODS[time];
    const mats = materials(model.palette, time);
    const fine = unit >= 4.5;
    const half = unit / 2;
    const get = (x: number, y: number, z: number) => blockAt(model, x, y, z);

    // Highest used layer: rays above it can stop.
    let peak = 0;
    for (let i = 0; i < model.cells.length; i += model.tall) {
        for (let z = model.tall - 1; z > peak; z--) if (model.cells[i + z]) peak = z;
    }
    yield;

    // Lamps, grouped by row so that a face only looks at the ones close to it.
    const lamps: Lamp[][] = [];
    if (!dim) {
        for (let row = 0; row < model.deep; row++) {
            for (const [x, y] of columnsOfRow(model, row, 4)) {
                for (let z = 0; z <= peak; z++) {
                    const lamp = lampFor(get(x, y, z), model.palette, time);
                    if (lamp) (lamps[row] = lamps[row] || []).push({ x: x + 0.5, y: y + 0.5, z: z + 0.5, ...lamp });
                }
            }
            yield;
        }
    }
    yield;

    let hazeNow = 0;
    const css = (c: Rgb): string => {
        let [r, g, b] = c;
        if (dim) {
            const grey = r * 0.3 + g * 0.55 + b * 0.15;
            const tone: Rgb = night ? [84, 92, 110] : [196, 201, 211];
            // Without lamps a night island needs a little more light to stay readable on a dark card.
            const lift = night ? 1.22 : 1;
            const keep = 0.14;
            r = (grey + (r - grey) * keep) * 0.72 * lift + tone[0] * 0.28;
            g = (grey + (g - grey) * keep) * 0.72 * lift + tone[1] * 0.28;
            b = (grey + (b - grey) * keep) * 0.72 * lift + tone[2] * 0.28;
        }
        if (haze && hazeNow > 0) {
            r += (haze.color[0] - r) * hazeNow;
            g += (haze.color[1] - g) * hazeNow;
            b += (haze.color[2] - b) * hazeNow;
        }

        return `rgb(${Math.min(255, r) | 0},${Math.min(255, g) | 0},${Math.min(255, b) | 0})`;
    };

    /** 1 when the sun reaches the point, else 0. */
    const sunlit = (x: number, y: number, z: number): number => {
        for (let i = 1; i < 26; i++) {
            const t = i * 0.55;
            const pz = z + SUN[2] * t;
            if (pz > peak + 1) return 1;
            const kind = get(Math.floor(x + SUN[0] * t), Math.floor(y + SUN[1] * t), Math.floor(pz));
            if (isSolid(kind) || kind === K.crystal || kind === K.roofSlab) return 0;
        }

        return 1;
    };

    const blocked = (lamp: Lamp, x: number, y: number, z: number, d: number): boolean => {
        const steps = Math.ceil(d * 1.6);
        for (let i = 1; i < steps; i++) {
            const t = i / steps;
            const px = Math.floor(x + (lamp.x - x) * t);
            const py = Math.floor(y + (lamp.y - y) * t);
            const pz = Math.floor(z + (lamp.z - z) * t);
            if (px === Math.floor(lamp.x) && py === Math.floor(lamp.y) && pz === Math.floor(lamp.z)) return false;
            if (isSolid(get(px, py, pz))) return true;
        }

        return false;
    };

    /** Light on a face of the cell, as a multiplier per channel. */
    const lightOn = (face: Face, x: number, y: number, z: number, height = 1): Rgb => {
        const px = face === RIGHT ? x + 1.02 : x + 0.5;
        const py = face === LEFT ? y + 1.02 : y + 0.5;
        const pz = face === TOP ? z + height + 0.02 : z + 0.5;
        const sun = SUN_ON[face] ? SUN_ON[face] * sunlit(px, py, pz) : 0;
        // Contact shading: every neighbour around the open side takes a little ambient light away.
        let close = 0;
        if (face === TOP) {
            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) if ((dx || dy) && isSolid(get(x + dx, y + dy, z + 1))) close++;
            }
        } else {
            const ax = face === RIGHT ? x + 1 : x;
            const ay = face === LEFT ? y + 1 : y;
            const bx = face === RIGHT ? 0 : 1;
            const by = 1 - bx;
            if (isSolid(get(ax, ay, z - 1))) close += 1.5;
            if (isSolid(get(ax, ay, z + 1))) close += 1.5;
            if (isSolid(get(ax + bx, ay + by, z))) close++;
            if (isSolid(get(ax - bx, ay - by, z))) close++;
        }
        let ambient = mood.faces[face] * (1 - Math.min(0.34, close * 0.055));
        // The underside of a floating island sinks into shade.
        if (z < model.ground - 1 && model.shape === 'island')
            ambient *= 1 - Math.min(0.3, (model.ground - 1 - z) * 0.05);
        const light: Rgb = [
            mood.ambient[0] * ambient + mood.sun[0] * sun,
            mood.ambient[1] * ambient + mood.sun[1] * sun,
            mood.ambient[2] * ambient + mood.sun[2] * sun,
        ];
        const glow: Rgb = [0, 0, 0];
        const row = x + y;
        for (let v = Math.max(0, row - 8); v <= row + 8; v++) {
            const near = lamps[v];
            if (!near) continue;
            for (const lamp of near) {
                const dx = lamp.x - px;
                if (dx > lamp.reach || dx < -lamp.reach) continue;
                const dy = lamp.y - py;
                const dz = lamp.z - pz;
                const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
                if (d >= lamp.reach) continue;
                const facing = face === TOP ? dz : face === LEFT ? dy : dx;
                if (facing < -0.3 || blocked(lamp, px, py, pz, d)) continue;
                // Rounded to steps, so the light spreads in blocks instead of a smooth glow.
                const fall = 1 - d / lamp.reach;
                const power = Math.ceil(fall * (0.55 + (0.45 * Math.max(0, facing)) / (d + 0.01)) * 6) / 6;
                glow[0] += lamp.color[0] * power;
                glow[1] += lamp.color[1] * power;
                glow[2] += lamp.color[2] * power;
            }
        }

        // Lamplight adds up softly: many lamps close together never burn a face out to white.
        for (let i = 0; i < 3; i++) light[i] += LAMP_LIMIT * (1 - Math.exp(-glow[i] * 1.15));

        return light;
    };

    const lit = (color: Rgb, light: Rgb): Rgb => [color[0] * light[0], color[1] * light[1], color[2] * light[2]];

    /**
     * Fills a rectangle on a face plane. `a` runs along x (top, left) or y (right); `b` along y (top) or up.
     * It is grown by a third of a pixel so that neighbours leave no hairline between them.
     */
    const quad = (face: Face, x: number, y: number, z: number, a0: number, b0: number, a1: number, b1: number) => {
        const corners: number[] = [];
        const push = (px: number, py: number, pz: number) =>
            corners.push(originX + (px - py) * unit, originY + (px + py) * half - pz * unit);
        if (face === TOP) {
            push(x + a0, y + b0, z);
            push(x + a1, y + b0, z);
            push(x + a1, y + b1, z);
            push(x + a0, y + b1, z);
        } else if (face === LEFT) {
            push(x + a0, y, z + b1);
            push(x + a1, y, z + b1);
            push(x + a1, y, z + b0);
            push(x + a0, y, z + b0);
        } else {
            push(x, y + a1, z + b1);
            push(x, y + a0, z + b1);
            push(x, y + a0, z + b0);
            push(x, y + a1, z + b0);
        }
        const cx = (corners[0] + corners[2] + corners[4] + corners[6]) / 4;
        const cy = (corners[1] + corners[3] + corners[5] + corners[7]) / 4;
        pen.beginPath();
        for (let i = 0; i < 8; i += 2) {
            const sx = corners[i] + Math.sign(Math.round((corners[i] - cx) * 8)) * 0.32;
            const sy = corners[i + 1] + Math.sign(Math.round((corners[i + 1] - cy) * 8)) * 0.32;
            if (i) pen.lineTo(sx, sy);
            else pen.moveTo(sx, sy);
        }
        pen.closePath();
        pen.fill();
    };

    /** A small box inside the cell, given as [x0, y0, z0, x1, y1, z1]. `own` colours glow by themselves. */
    const box = (x: number, y: number, z: number, b: number[], color: Rgb, own = false) => {
        const light = own ? undefined : [TOP, LEFT, RIGHT].map((f) => lightOn(f as Face, x, y, z, 0.4));
        const faceTone = [1.06, 0.98, 0.84];
        const tone = (f: Face) => css(light ? lit(color, light[f]) : scale(color, faceTone[f]));
        pen.fillStyle = tone(LEFT);
        quad(LEFT, x, y + b[4], z, b[0], b[2], b[3], b[5]);
        pen.fillStyle = tone(RIGHT);
        quad(RIGHT, x + b[3], y, z, b[1], b[2], b[4], b[5]);
        pen.fillStyle = tone(TOP);
        quad(TOP, x, y, z + b[5], b[0], b[1], b[3], b[4]);
    };

    const glows = night && !dim;
    const glass = dim ? GLASS_OFF : night ? GLOW : GLASS_DAY;

    /** Extra drawing on the left or right side of a full block: panes, doors, grass lips, ore. */
    const dress = (kind: number, face: Face, x: number, y: number, z: number, light: Rgb, tint: number) => {
        const px = face === RIGHT ? x + 1 : x;
        const py = face === LEFT ? y + 1 : y;
        const patch = (a0: number, b0: number, a1: number, b1: number, color: Rgb, own = false) => {
            pen.fillStyle = css(own ? color : lit(color, light));
            quad(face, px, py, z, a0, b0, a1, b1);
        };
        if (kind === K.grass) {
            const low = 0.52 + 0.2 * cellNoise(x, y, z, face);
            patch(0, low, 1, 1, scale(model.palette.grass, 0.94 * tint));
            if (fine)
                patch(
                    0.5 * Math.round(cellNoise(x, y, z, 5)),
                    low - 0.18,
                    0.5 + 0.5 * Math.round(cellNoise(x, y, z, 5)),
                    low + 0.05,
                    scale(model.palette.grass, 0.94 * tint)
                );
        } else if (kind === K.window || kind === K.brickWindow || kind === K.trimWindow) {
            const slit = kind === K.brickWindow;
            const a = slit ? 0.3 : 0.16;
            patch(a - 0.08, 0.1, 1.08 - a, 0.92, scale(model.palette.trim, 0.72));
            patch(a, 0.18, 1 - a, 0.84, glows ? scale(glass, face === LEFT ? 1 : 0.93) : glass, glows);
            if (fine && !slit) patch(0.46, 0.18, 0.54, 0.84, scale(model.palette.trim, 0.72));
            if (fine && !glows && !dim) patch(a, 0.6, 0.34, 0.84, [214, 238, 246]);
        } else if (kind === K.door && face === LEFT) {
            patch(0.1, 0, 0.9, 0.94, scale(model.palette.trim, 0.62));
            patch(0.2, 0, 0.8, 0.84, scale(model.palette.trim, 0.98));
            if (fine) patch(0.62, 0.36, 0.72, 0.48, [240, 200, 110]);
        } else if (kind === K.ore) {
            const color = model.palette.ore;
            const flip = cellNoise(x, y, z, face) > 0.5;
            patch(flip ? 0.12 : 0.5, 0.5, flip ? 0.46 : 0.86, 0.84, color);
            patch(flip ? 0.56 : 0.16, 0.14, flip ? 0.84 : 0.42, 0.42, scale(color, 0.92));
        } else if (kind === K.ember) {
            patch(0.15, 0.4, 0.5, 0.7, [255, 140, 50], glows);
        } else if (fine && kind === K.brick) {
            const shift = z & 1 ? 0.28 : 0.68;
            patch(0, 0.46, 1, 0.52, scale([162, 166, 182], 0.8));
            patch(shift, 0.52, shift + 0.06, 1, scale([162, 166, 182], 0.8));
        } else if (fine && kind === K.log) {
            patch(0.3, 0.1, 0.42, 0.9, scale(model.palette.log, 0.82));
        } else if (kind === K.fall || kind === K.lavaFall) {
            const n = cellNoise(x, y, 0, face);
            patch(
                n * 0.6,
                0,
                n * 0.6 + 0.22,
                1,
                kind === K.fall ? [232, 248, 255] : [255, 206, 92],
                glows && kind === K.lavaFall
            );
        }
    };

    const crystalTone = mix(model.palette.crystal, [255, 255, 255], 0.12);

    /** Draws one of the small shapes. */
    const shape = (kind: number, x: number, y: number, z: number) => {
        const p = model.palette;
        const n = cellNoise(x, y, z, 2);
        const bx = (b: number[], color: Rgb, own = false) => box(x, y, z, b, color, own);
        switch (kind) {
            case K.lantern:
                bx([0.3, 0.3, 0, 0.7, 0.7, 0.62], dim ? GLASS_OFF : glows ? [255, 214, 120] : [250, 206, 116], glows);
                bx([0.22, 0.22, 0.62, 0.78, 0.78, 0.8], [84, 74, 84]);
                break;
            case K.fence:
                bx([0.4, 0.4, 0, 0.6, 0.6, 1], scale(p.trim, 0.85));
                break;
            case K.flower:
                bx([0.44, 0.44, 0, 0.56, 0.56, 0.35], p.leaves);
                bx([0.32, 0.32, 0.32, 0.68, 0.68, 0.6], n > 0.4 ? p.flower : [255, 246, 236]);
                break;
            case K.tuft:
                bx([0.2, 0.5, 0, 0.36, 0.66, 0.42], scale(p.grass, 0.82));
                bx([0.55, 0.25, 0, 0.72, 0.42, 0.55], scale(p.grass, 0.9));
                break;
            case K.toadstool:
            case K.glowcap: {
                const glowing = kind === K.glowcap;
                bx([0.4, 0.4, 0, 0.6, 0.6, 0.35], [238, 226, 206]);
                bx([0.22, 0.22, 0.35, 0.78, 0.78, 0.68], glowing ? p.flower : p.cap, glowing && glows);
                break;
            }
            case K.cactus: {
                const more = get(x, y, z + 1) === K.cactus;
                bx([0.18, 0.18, 0, 0.82, 0.82, more ? 1 : 0.9], [98, 168, 88]);
                if (!more && n > 0.4) bx([0.36, 0.36, 0.9, 0.64, 0.64, 1.1], [244, 130, 150]);
                break;
            }
            case K.crystal:
                bx([0.12, 0.12, 0, 0.88, 0.88, 1], scale(crystalTone, 0.92 + n * 0.14), glows);
                break;
            case K.crystalSmall:
                bx([0.26, 0.26, 0, 0.74, 0.74, 0.75], mix(crystalTone, [255, 255, 255], 0.2), glows);
                break;
            case K.sheep:
                bx([0.12, 0.3, 0, 0.3, 0.7, 0.3], [90, 78, 82]);
                bx([0.62, 0.3, 0, 0.8, 0.7, 0.3], [90, 78, 82]);
                bx([0.04, 0.2, 0.24, 0.84, 0.8, 0.8], [250, 246, 238]);
                bx([0.78, 0.32, 0.5, 1.08, 0.68, 0.92], [96, 82, 86]);
                break;
            case K.bush:
                bx([0.1, 0.1, 0, 0.9, 0.9, 0.62], p.leavesAlt);
                break;
            case K.crop:
                bx([0.1, 0.1, 0, 0.9, 0.36, 0.46 + n * 0.18], [226, 190, 84]);
                bx([0.1, 0.6, 0, 0.9, 0.86, 0.5 + n * 0.18], [238, 204, 98]);
                break;
            case K.snowLayer:
                bx([0, 0, 0, 1, 1, 0.24], mats[K.snowLayer].top);
                break;
            case K.roofSlab:
                bx([0, 0, 0, 1, 1, 0.42], mats[K.roofSlab].top);
                break;
            case K.flag:
                bx([0.4, 0.4, 0, 0.58, 0.58, 1], scale(p.trim, 0.85));
                bx([0.58, 0.42, 0.3, 1.7, 0.56, 0.98], p.flag);
                break;
            case K.campfire:
                bx([0.12, 0.38, 0, 0.88, 0.62, 0.2], p.log);
                bx([0.38, 0.12, 0, 0.62, 0.88, 0.2], p.log);
                if (!dim) {
                    bx([0.28, 0.28, 0.2, 0.72, 0.72, 0.6], [255, 136, 44], true);
                    bx([0.38, 0.38, 0.6, 0.62, 0.62, 0.95], [255, 210, 96], true);
                }
                break;
            case K.boat:
                bx([-0.4, 0.12, -0.05, 1.4, 0.88, 0.25], [150, 98, 64]);
                bx([-0.6, 0.12, 0.2, 1.6, 0.88, 0.45], [176, 118, 78]);
                bx([0.42, 0.42, 0.45, 0.56, 0.56, 1], [120, 84, 60]);
                break;
            case K.sail:
                bx([0.42, 0.42, 0, 0.56, 0.56, 1.5], [120, 84, 60]);
                bx([-0.35, 0.44, 0, 0.98, 0.56, 0.7], [252, 246, 234]);
                bx([-0.1, 0.44, 0.7, 0.76, 0.56, 1.25], p.flag);
                break;
            case K.chimney:
                bx([0.12, 0.12, 0, 0.88, 0.88, 0.45], [150, 152, 166]);
                break;
            case K.frondX:
                bx([0, 0.22, 0.3, 1, 0.78, 0.62], n > 0.5 ? p.leaves : p.leavesAlt);
                break;
            case K.frondY:
                bx([0.22, 0, 0.3, 0.78, 1, 0.62], n > 0.5 ? p.leaves : p.leavesAlt);
                break;
            case K.trunk:
                bx([0.24, 0.24, 0, 0.76, 0.76, 1], mats[K.trunk].side);
                break;
            case K.reed:
                bx([0.3, 0.3, 0, 0.44, 0.44, 0.9], [136, 160, 84]);
                bx([0.6, 0.5, 0, 0.74, 0.64, 0.7], [150, 172, 92]);
                break;
            case K.bladeV:
                bx([0.42, 0.1, 0, 0.58, 0.24, 1], p.trim);
                bx([0.58, 0.12, 0, 1, 0.2, 1], [250, 243, 228]);
                break;
            case K.bladeH:
                bx([0, 0.1, 0.42, 1, 0.24, 0.58], p.trim);
                bx([0, 0.12, 0.58, 1, 0.2, 1], [250, 243, 228]);
                break;
            case K.hub:
                bx([0.3, 0, 0.3, 0.7, 0.36, 0.7], scale(p.trim, 0.8));
                break;
        }
    };

    for (let row = 0; row < model.deep; row++) {
        hazeNow = haze ? haze.amount(row) : 0;
        for (const [x, y] of columnsOfRow(model, row)) {
            for (let z = 0; z <= peak; z++) {
                const kind = get(x, y, z);
                if (!kind) continue;
                const liquid = isLiquid(kind);
                if (!isSolid(kind) && !liquid) {
                    shape(kind, x, y, z);
                    continue;
                }
                const mat = mats[kind];
                const tint = 1 + (cellNoise(x, y, z) - 0.5) * 2 * mat.grain;
                const molten = kind === K.lava || kind === K.lavaFall;
                const own = (molten && !dim) || (kind === K.beacon && glows);
                const hides = (other: number) => isSolid(other) || (liquid && isLiquid(other));
                const surface = liquid && !isLiquid(get(x, y, z + 1)) ? 0.84 : 1;

                if (!hides(get(x, y + 1, z))) {
                    const light: Rgb = own ? [1, 1, 1] : lightOn(LEFT, x, y, z);
                    pen.fillStyle = css(lit(scale(mat.side, tint), light));
                    quad(LEFT, x, y + 1, z, 0, 0, 1, surface);
                    dress(kind, LEFT, x, y, z, light, tint);
                }
                if (!hides(get(x + 1, y, z))) {
                    const light: Rgb = own ? [0.86, 0.84, 0.84] : lightOn(RIGHT, x, y, z);
                    pen.fillStyle = css(lit(scale(mat.side, tint), light));
                    quad(RIGHT, x + 1, y, z, 0, 0, 1, surface);
                    dress(kind, RIGHT, x, y, z, light, tint);
                }
                if (surface < 1 || !hides(get(x, y, z + 1))) {
                    const light: Rgb = own ? [1, 1, 1] : lightOn(TOP, x, y, z, surface);
                    let color = scale(mat.top, tint);
                    if (kind === K.water) {
                        // Shallow water along the shore is lighter.
                        const shore =
                            isSolid(get(x - 1, y, z)) ||
                            isSolid(get(x, y - 1, z)) ||
                            isSolid(get(x + 1, y, z)) ||
                            isSolid(get(x, y + 1, z));
                        if (shore) color = mix(color, [186, 236, 240], 0.3);
                    }
                    pen.fillStyle = css(lit(color, light));
                    quad(TOP, x, y, z + surface, 0, 0, 1, 1);
                    if (fine && !liquid) {
                        const n = cellNoise(x, y, z, 4);
                        if (n > 0.45 && mat.grain > 0.03) {
                            const a = n > 0.72 ? 0.5 : 0;
                            const b = (n * 10) % 1 > 0.5 ? 0.5 : 0;
                            pen.fillStyle = css(lit(scale(mat.top, tint * (n > 0.6 ? 1.06 : 0.94)), light));
                            quad(TOP, x, y, z + 1, a, b, a + 0.5, b + 0.5);
                        }
                        // A bright front rim makes every step in the terrain readable.
                        pen.fillStyle = css(mix(lit(scale(mat.top, tint), light), [255, 255, 255], night ? 0.1 : 0.24));
                        if (!isSolid(get(x, y + 1, z)) && !isLiquid(get(x, y + 1, z)))
                            quad(TOP, x, y, z + 1, 0, 0.88, 1, 1);
                        if (!isSolid(get(x + 1, y, z)) && !isLiquid(get(x + 1, y, z)))
                            quad(TOP, x, y, z + 1, 0.88, 0, 1, 1);
                    }
                }
            }
        }
        yield;
    }
}

/** Runs a painter to the end in one go. */
export const paintAll = (pen: Pen, model: VoxelModel, options: PaintOptions): void => {
    const work = paint(pen, model, options);
    while (!work.next().done);
};

/** Where a model sits in a square picture. */
export interface Frame {
    unit: number;
    originX: number;
    originY: number;
}

/** Finds the scale and position that centre an island in a square of `pixels` device pixels. */
export const frameIsland = (model: VoxelModel, pixels: number): Frame => {
    let left = Infinity;
    let right = -Infinity;
    let up = Infinity;
    let down = -Infinity;
    for (let y = 0; y < model.across; y++) {
        for (let x = 0; x < model.across; x++) {
            for (let z = 0; z < model.tall; z++) {
                if (!blockAt(model, x, y, z)) continue;
                left = Math.min(left, x - y - 1);
                right = Math.max(right, x - y + 1);
                up = Math.min(up, (x + y) / 2 - z - 1);
                down = Math.max(down, (x + y) / 2 + 1 - z);
            }
        }
    }
    const room = pixels * 0.97;
    // Small islands are not blown up: blocks keep a similar size from one server to the next.
    const unit = Math.min(room / Math.max(right - left, 24), room / Math.max(down - up, 24));

    return {
        unit,
        originX: Math.round(pixels / 2 - ((left + right) / 2) * unit),
        originY: Math.round(pixels / 2 - ((up + down) / 2) * unit),
    };
};

/** Square stars behind an island at night, fixed for a seed. */
export const paintStars = (pen: Pen, seed: string, pixels: number, count = 9): void => {
    const r = createRandom(`stars:${seed}`);
    for (let i = 0; i < count; i++) {
        const size = Math.max(1, Math.round((pixels / 96) * (r.chance(0.3) ? 1.5 : 0.9)));
        pen.fillStyle = r.chance(0.3) ? 'rgba(255,226,170,0.8)' : 'rgba(190,208,245,0.6)';
        pen.fillRect(Math.round(r.next() * (pixels - size)), Math.round(r.next() * pixels * 0.62), size, size);
    }
};

/** True when nothing stands between the viewer and the top of a block. */
export const isOpen = (model: VoxelModel, x: number, y: number, z: number): boolean => {
    for (let i = 0; i < 12; i++) {
        const h = z + i + 1;
        if (
            blockAt(model, x + i, y + i, h) ||
            blockAt(model, x + i + 1, y + i, h) ||
            blockAt(model, x + i, y + i + 1, h) ||
            blockAt(model, x + i + 1, y + i + 1, h)
        ) {
            return false;
        }
    }

    return true;
};

/** The places of an island that move while its server runs, as positions on the finished picture. */
export interface LiveSpots {
    /** Centres of open water surfaces. */
    water: [number, number][];
    /** Upper left corners of the visible left face of falling liquid, with the liquid kind. */
    falls: [number, number, number][];
    /** Centres of lantern bodies. */
    lanterns: [number, number][];
    /** Where smoke starts. */
    smoke: [number, number][];
}

/** Collects the moving places of an island once, so that a frame only has to draw a few rectangles. */
export const findLiveSpots = (model: VoxelModel, frame: Frame): LiveSpots => {
    const { unit, originX, originY } = frame;
    const spots: LiveSpots = { water: [], falls: [], lanterns: [], smoke: [] };
    const project = (x: number, y: number, z: number): [number, number] => [
        originX + (x - y) * unit,
        originY + ((x + y) / 2 - z) * unit,
    ];
    for (let y = 0; y < model.across; y++) {
        for (let x = 0; x < model.across; x++) {
            for (let z = 0; z < model.tall; z++) {
                const kind = blockAt(model, x, y, z);
                if (kind === K.water && !blockAt(model, x, y, z + 1) && isOpen(model, x, y, z)) {
                    spots.water.push(project(x + 0.5, y + 0.5, z + 0.84));
                } else if ((kind === K.fall || kind === K.lavaFall) && !blockAt(model, x, y + 1, z)) {
                    spots.falls.push([...project(x, y + 1, z + 0.84), kind]);
                } else if (kind === K.lantern && isOpen(model, x, y, z)) {
                    spots.lanterns.push(project(x + 0.5, y + 0.5, z + 0.1));
                }
            }
        }
    }
    model.smoke.forEach(([x, y, z]) => spots.smoke.push(project(x + 0.5, y + 0.5, z)));

    return spots;
};

/** Draws the moving parts of a running island on top of its finished picture. `tick` counts frames. */
export const paintLive = (pen: Pen, spots: LiveSpots, unit: number, time: Daytime, tick: number): void => {
    const night = time === 'night';
    const px = Math.max(1, Math.round(unit * 0.26));
    const water = spots.water.length;
    if (water) {
        pen.fillStyle = night ? 'rgba(196,220,255,0.5)' : 'rgba(255,255,255,0.75)';
        for (let i = 0; i < Math.min(4, Math.ceil(water / 5)); i++) {
            const [x, y] = spots.water[Math.floor(cellNoise(i, tick >> 2, 1) * water)];
            pen.fillRect(Math.round(x - unit * 0.5), Math.round(y), Math.round(unit * (tick & 2 ? 1 : 0.6)), px);
        }
    }
    spots.falls.forEach(([x, y, kind], i) => {
        const step = ((tick + (i % 3)) % 4) / 4;
        pen.fillStyle =
            kind === K.lavaFall ? 'rgba(255,226,130,0.75)' : night ? 'rgba(214,232,255,0.45)' : 'rgba(255,255,255,0.8)';
        pen.fillRect(
            Math.round(x + unit * (i % 2 ? 0.55 : 0.2)),
            Math.round(y + unit * (0.2 + step)),
            px,
            Math.round(unit * 0.4)
        );
    });
    if (night) {
        spots.lanterns.forEach(([x, y], i) => {
            // Mostly steady, with a short flicker now and then.
            if (cellNoise(i, tick, 3) < 0.72) return;
            pen.fillStyle = 'rgba(255,246,210,0.75)';
            pen.fillRect(
                Math.round(x - unit * 0.3),
                Math.round(y - unit * 0.45),
                Math.round(unit * 0.6),
                Math.round(unit * 0.5)
            );
        });
    }
    spots.smoke.forEach(([x, y]) => {
        for (let i = 0; i < 3; i++) {
            const age = ((tick + i * 6) % 18) / 18;
            const size = Math.max(1, Math.round(unit * (0.8 - age * 0.35)));
            pen.fillStyle = night ? `rgba(134,146,178,${0.7 * (1 - age)})` : `rgba(176,186,202,${0.85 * (1 - age)})`;
            pen.fillRect(
                Math.round(x + unit * (age * 1.3 - 0.35)),
                Math.round(y - unit * age * 3.6 - size),
                size,
                size
            );
        }
    });
};
