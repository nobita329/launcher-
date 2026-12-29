/* The one part that has to be built: the drawing code of the islands (TypeScript, from the panel) becomes one JavaScript file. */
import { build } from 'esbuild'
await build({ entryPoints: ['art/island.ts'], bundle: true, format: 'esm', minify: true, target: 'chrome140', outfile: 'src/ui/gen/island.js' })
