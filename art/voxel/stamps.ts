/** Small hand-designed things that are stamped into a voxel model: trees, houses, towers and other landmarks. */
import { blockAt, isSolid, K, Random, setBlock, VoxelModel } from './blocks';

/** Places a block only where there is air or something soft, so foliage never eats into walls. */
const soft = (m: VoxelModel, x: number, y: number, z: number, kind: number) => {
    const there = blockAt(m, x, y, z);
    if (there === K.air || there > K.lavaFall) setBlock(m, x, y, z, kind);
};

const leaf = (r: Random) => (r.chance(0.3) ? K.leavesAlt : K.leaves);

/** A round tree. `z` is the first free height above the ground; `big` widens the crown. */
export const roundTree = (m: VoxelModel, r: Random, x: number, y: number, z: number, big = false, bloom = false) => {
    const foliage = () => (bloom ? K.bloom : leaf(r));
    const trunk = big ? 3 : r.int(1, 2);
    for (let i = 0; i <= trunk; i++) setBlock(m, x, y, z + i, K.log);
    const reach = big ? 2 : 1;
    const layers = big ? 3 : 2;
    for (let l = 0; l < layers; l++) {
        for (let dx = -reach; dx <= reach; dx++) {
            for (let dy = -reach; dy <= reach; dy++) {
                const corner = Math.abs(dx) === reach && Math.abs(dy) === reach;
                if (corner && (big || l > 0 || r.chance(0.35))) continue;
                soft(m, x + dx, y + dy, z + trunk + l, foliage());
            }
        }
    }
    const top = z + trunk + layers;
    for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
            if (big ? Math.abs(dx) + Math.abs(dy) < 2 : dx === 0 && dy === 0) soft(m, x + dx, y + dy, top, foliage());
        }
    }
};

/** A conifer with stepped tiers; `snowy` puts snow on the ledges. */
export const pine = (m: VoxelModel, r: Random, x: number, y: number, z: number, tall = false, snowy = false) => {
    setBlock(m, x, y, z, K.log);
    const tiers = tall ? [2, 1, 1, 0, 0] : [1, 1, 0, 0];
    tiers.forEach((reach, i) => {
        for (let dx = -reach; dx <= reach; dx++) {
            for (let dy = -reach; dy <= reach; dy++) {
                const far = Math.abs(dx) + Math.abs(dy);
                if (reach === 2 ? far > 2 : i % 2 === 1 && far > 1) continue;
                soft(m, x + dx, y + dy, z + 1 + i, leaf(r));
                if (snowy && far > 0 && r.chance(0.55)) soft(m, x + dx, y + dy, z + 2 + i, K.snowLayer);
            }
        }
    });
    if (snowy) soft(m, x, y, z + 1 + tiers.length, K.snowLayer);
};

/** A palm with four drooping fronds. */
export const palm = (m: VoxelModel, r: Random, x: number, y: number, z: number) => {
    const h = r.int(3, 4);
    for (let i = 0; i < h; i++) setBlock(m, x, y, z + i, K.trunk);
    setBlock(m, x, y, z + h, K.leaves);
    soft(m, x + 1, y, z + h, K.frondX);
    soft(m, x - 1, y, z + h, K.frondX);
    soft(m, x, y + 1, z + h, K.frondY);
    soft(m, x, y - 1, z + h, K.frondY);
    soft(m, x + 2, y, z + h - 1, K.frondX);
    soft(m, x - 2, y, z + h - 1, K.frondX);
    soft(m, x, y + 2, z + h - 1, K.frondY);
    soft(m, x, y - 2, z + h - 1, K.frondY);
};

/** A flat-topped tree with a leaning trunk. */
export const flatTree = (m: VoxelModel, r: Random, x: number, y: number, z: number) => {
    setBlock(m, x, y, z, K.log);
    setBlock(m, x, y, z + 1, K.log);
    const side = r.chance(0.5);
    const cx = x - (side ? 1 : 0);
    const cy = y - (side ? 0 : 1);
    setBlock(m, cx, cy, z + 2, K.log);
    for (let dx = -2; dx <= 2; dx++) {
        for (let dy = -2; dy <= 2; dy++) {
            if (Math.abs(dx) + Math.abs(dy) < 4) soft(m, cx + dx, cy + dy, z + 3, leaf(r));
            if (Math.abs(dx) + Math.abs(dy) < 2) soft(m, cx + dx, cy + dy, z + 4, leaf(r));
        }
    }
};

/** A giant toadstool. A `home` has a door and a lit window in its thick stem. */
export const toadstool = (m: VoxelModel, r: Random, x: number, y: number, z: number, home = false) => {
    const wide = home ? 1 : 0;
    const h = home ? 3 : r.int(2, 3);
    for (let i = 0; i < h; i++) {
        for (let dx = -wide; dx <= wide; dx++) {
            for (let dy = -wide; dy <= wide; dy++) setBlock(m, x + dx, y + dy, z + i, K.stem);
        }
    }
    if (home) {
        setBlock(m, x, y + 1, z, K.door);
        setBlock(m, x + 1, y, z + 1, K.window);
        setBlock(m, x, y + 1, z + 1, K.window);
    }
    const reach = home ? 3 : r.int(1, 2);
    for (let dx = -reach; dx <= reach; dx++) {
        for (let dy = -reach; dy <= reach; dy++) {
            const far = Math.max(Math.abs(dx), Math.abs(dy));
            const corner = Math.abs(dx) === reach && Math.abs(dy) === reach;
            if (reach > 1 && corner) continue;
            soft(m, x + dx, y + dy, z + h, r.chance(0.2) ? K.capSpot : K.cap);
            if (far < reach) soft(m, x + dx, y + dy, z + h + 1, r.chance(0.22) ? K.capSpot : K.cap);
            if (home && far < reach - 1 && dx * dy === 0) soft(m, x + dx, y + dy, z + h + 2, K.cap);
        }
    }
};

/**
 * A house with a stepped gable roof. `(x, y)` is its back corner; it covers `long` by 3 columns, turned by
 * `turn`. Walls are `K.wall` with `K.trim` corner posts.
 */
export const house = (
    m: VoxelModel,
    x: number,
    y: number,
    z: number,
    turn: boolean,
    long = 4,
    storeys = 2,
    roof: number = K.roof
) => {
    const put = (a: number, b: number, h: number, kind: number) =>
        turn ? setBlock(m, x + b, y + a, z + h, kind) : setBlock(m, x + a, y + b, z + h, kind);
    for (let a = 0; a < long; a++) {
        for (let b = 0; b < 3; b++) {
            for (let h = 0; h < storeys; h++) {
                const post = (a === 0 || a === long - 1) && b !== 1;
                put(a, b, h, post ? K.trim : K.wall);
            }
            put(a, b, storeys, b === 1 ? K.wall : roof);
        }
        put(a, 1, storeys + 1, roof);
        put(a, 3, storeys, K.air);
    }
    put(1, 2, 0, K.door);
    put(long - 2, 2, storeys - 1, K.window);
    if (long > 4) put(1, 2, storeys - 1, K.window);
    put(long - 1, 1, storeys - 1, K.window);
    // The chimney stands on the far side of the ridge, where it breaks the roof line.
    put(1, 0, storeys + 1, K.brick);
    put(1, 0, storeys + 2, K.chimney);
    m.smoke.push(turn ? [x, y + 1, z + storeys + 3] : [x + 1, y, z + storeys + 3]);
};

/** A square stone keep with battlements, lit slits and a flag. Covers 3 by 3 columns. */
export const keep = (m: VoxelModel, x: number, y: number, z: number, h: number) => {
    for (let dx = 0; dx < 3; dx++) {
        for (let dy = 0; dy < 3; dy++) {
            for (let i = 0; i < h; i++) setBlock(m, x + dx, y + dy, z + i, K.brick);
            if ((dx + dy) % 2 === 0 && !(dx === 1 && dy === 1)) setBlock(m, x + dx, y + dy, z + h, K.brick);
        }
    }
    setBlock(m, x + 1, y + 2, z, K.door);
    setBlock(m, x + 1, y + 2, z + h - 2, K.brickWindow);
    setBlock(m, x + 2, y + 1, z + h - 2, K.brickWindow);
    if (h > 5) setBlock(m, x + 2, y + 1, z + 1, K.brickWindow);
    setBlock(m, x + 1, y + 1, z + h, K.fence);
    setBlock(m, x + 1, y + 1, z + h + 1, K.fence);
    setBlock(m, x + 1, y + 1, z + h + 2, K.flag);
};

/** A banded lighthouse with a burning lamp room. Covers 3 by 3 columns at its foot. */
export const lighthouse = (m: VoxelModel, x: number, y: number, z: number, h: number) => {
    for (let dx = 0; dx < 3; dx++) {
        for (let dy = 0; dy < 3; dy++) {
            setBlock(m, x + dx, y + dy, z, K.brick);
            if (dx === 1 || dy === 1) {
                for (let i = 1; i <= h; i++) setBlock(m, x + dx, y + dy, z + i, (i >> 1) % 2 ? K.roof : K.wall);
            }
        }
    }
    setBlock(m, x + 1, y + 2, z + 1, K.door);
    const top = z + h + 1;
    for (let dx = 0; dx < 3; dx++) {
        for (let dy = 0; dy < 3; dy++) setBlock(m, x + dx, y + dy, top, K.trim);
    }
    setBlock(m, x + 1, y + 1, top + 1, K.beacon);
    setBlock(m, x + 1, y + 1, top + 2, K.roof);
};

/** A windmill with four sails on its left face. Covers 3 by 3 columns, the sails reach one further. */
export const windmill = (m: VoxelModel, x: number, y: number, z: number) => {
    for (let dx = 0; dx < 3; dx++) {
        for (let dy = 0; dy < 3; dy++) {
            for (let i = 0; i < 5; i++) {
                const corner = dx !== 1 && dy !== 1;
                if (i < 2 || !corner) setBlock(m, x + dx, y + dy, z + i, i < 2 ? K.brick : K.wall);
            }
            if (dx === 1 || dy === 1) setBlock(m, x + dx, y + dy, z + 5, K.roof);
        }
    }
    setBlock(m, x + 1, y + 1, z + 6, K.roof);
    setBlock(m, x + 1, y + 2, z, K.door);
    setBlock(m, x + 2, y + 1, z + 3, K.window);
    const hub = z + 4;
    setBlock(m, x + 1, y + 3, hub, K.hub);
    for (let i = 1; i <= 2; i++) {
        setBlock(m, x + 1, y + 3, hub + i, K.bladeV);
        setBlock(m, x + 1, y + 3, hub - i, K.bladeV);
        setBlock(m, x + 1 + i, y + 3, hub, K.bladeH);
        setBlock(m, x + 1 - i, y + 3, hub, K.bladeH);
    }
};

/** A stepped pyramid of side `side` (odd) with a lit doorway. */
export const pyramid = (m: VoxelModel, x: number, y: number, z: number, side: number) => {
    for (let l = 0; l * 2 < side; l++) {
        for (let dx = l; dx < side - l; dx++) {
            for (let dy = l; dy < side - l; dy++) setBlock(m, x + dx, y + dy, z + l, K.sandstone);
        }
    }
    const mid = side >> 1;
    setBlock(m, x + mid, y + side - 1, z, K.door);
    setBlock(m, x + mid, y + mid, z + mid, K.beacon);
};

/** A snow dome with a glowing entrance. Covers 5 by 5 columns. */
export const igloo = (m: VoxelModel, x: number, y: number, z: number) => {
    const rows = [2.6, 2.3, 1.2];
    rows.forEach((reach, l) => {
        for (let dx = -2; dx <= 2; dx++) {
            for (let dy = -2; dy <= 2; dy++) {
                if (Math.hypot(dx, dy) <= reach) setBlock(m, x + 2 + dx, y + 2 + dy, z + l, K.ice);
            }
        }
    });
    setBlock(m, x + 2, y + 5, z, K.trimWindow);
    setBlock(m, x + 4, y + 2, z + 1, K.window);
};

/** A two-storey pavilion with wide eaves. Covers 5 by 5 columns. */
export const pavilion = (m: VoxelModel, x: number, y: number, z: number) => {
    const square = (inset: number, h: number, kind: number) => {
        for (let dx = inset; dx < 5 - inset; dx++) {
            for (let dy = inset; dy < 5 - inset; dy++) setBlock(m, x + dx, y + dy, z + h, kind);
        }
    };
    square(1, 0, K.wall);
    square(1, 1, K.wall);
    square(0, 2, K.roofSlab);
    square(1, 2, K.roof);
    square(1, 3, K.wall);
    square(0, 4, K.roofSlab);
    square(1, 4, K.roof);
    square(2, 5, K.roof);
    [
        [1, 3],
        [3, 3],
        [3, 1],
    ].forEach(([dx, dy]) => {
        for (const h of [0, 1, 3]) setBlock(m, x + dx, y + dy, z + h, K.trim);
    });
    setBlock(m, x + 2, y + 3, z, K.door);
    setBlock(m, x + 2, y + 3, z + 3, K.window);
    setBlock(m, x + 3, y + 2, z + 1, K.window);
    setBlock(m, x + 3, y + 2, z + 3, K.window);
};

/** A weathered stone gate, partly broken and overgrown. Spans 5 columns, 2 deep. */
export const gate = (m: VoxelModel, r: Random, x: number, y: number, z: number, h = 5) => {
    for (let dy = 0; dy < 2; dy++) {
        for (let i = 0; i < h; i++) {
            setBlock(m, x, y + dy, z + i, r.chance(0.25) ? K.moss : K.brick);
            setBlock(m, x + 4, y + dy, z + i, r.chance(0.25) ? K.moss : K.brick);
        }
        for (let dx = 0; dx < 5; dx++) {
            setBlock(m, x + dx, y + dy, z + h, r.chance(0.3) ? K.moss : K.brick);
            if (dx > 0 && dx < 4 && dy === 0) setBlock(m, x + dx, y, z + h + 1, K.brick);
        }
    }
    setBlock(m, x + 2, y, z + h - 1, K.lantern);
};

/** A tent with a campfire beside it. Covers 4 by 3 columns. */
export const camp = (m: VoxelModel, x: number, y: number, z: number) => {
    for (let a = 0; a < 4; a++) {
        for (let b = 0; b < 3; b++) setBlock(m, x + b, y + a, z, b === 1 && a === 3 ? K.door : K.roof);
        setBlock(m, x + 1, y + a, z + 1, a % 3 ? K.roof : K.trim);
    }
    setBlock(m, x + 4, y + 4, z, K.campfire);
    m.smoke.push([x + 4, y + 4, z + 1]);
};

/** A cluster of tall glowing crystals around `(x, y)`. */
export const crystals = (m: VoxelModel, r: Random, x: number, y: number, z: number, h: number) => {
    for (let i = 0; i < h; i++) setBlock(m, x, y, z + i, K.crystal);
    setBlock(m, x, y, z + h, K.crystalSmall);
    [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
    ].forEach(([dx, dy]) => {
        if (!r.chance(0.75) || isSolid(blockAt(m, x + dx, y + dy, z))) return;
        const tall = r.int(0, Math.max(0, h - 2));
        for (let i = 0; i < tall; i++) setBlock(m, x + dx, y + dy, z + i, K.crystal);
        setBlock(m, x + dx, y + dy, z + tall, K.crystalSmall);
    });
};
