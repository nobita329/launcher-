/* Reads and paints one region away from the page, so that the page stays smooth. */
import { readRegion } from '../addons/map/region.js'
import { paintRegion } from '../addons/map/paint.js'

onmessage = async ({ data: { n, bytes, mode, relief } }) => {
    try {
        const region = await readRegion(bytes, mode), picture = paintRegion(region, relief)
        postMessage({ n, region, picture }, [picture.buffer, region.blocks.buffer, region.heights.buffer, region.depths.buffer, region.biomes.buffer])
    } catch (error) { postMessage({ n, error: String(error?.message ?? error) }) }
}
