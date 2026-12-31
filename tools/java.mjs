/* Fetches the Java that goes into the installer, from the same place and with the same checksums as the launcher does it later.
   These three are OpenJDK, built by Microsoft, and may be passed on; their licences lie in the folder "legal" of each. Java 8, which
   Minecraft 1.16.5 and older need, is Oracle's and may not: the launcher fetches that one from Mojang when somebody needs it. */
import { stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { download, missing } from '../src/core/download.js'
import { Java } from '../src/core/java.js'
import { introduce } from '../src/core/net.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'work', 'bundle'), java = new Java(root, { os: 'windows', arch: 'x64' })
introduce('java-edition-launcher-build')
// Minecraft 26.1 and newer, 1.20.5 to 1.21.11, 1.18 to 1.20.4
for (const component of ['java-runtime-epsilon', 'java-runtime-delta', 'java-runtime-gamma']) {
    const home = join(root, 'java', component), all = Object.entries(await java.files(component)).filter(([, x]) => x.type === 'file')
    const list = all.map(([way, x]) => ({ ...x.downloads.raw, path: join(home, way) })), left = await missing(list, { deep: true })
    await download(left, { root })
    if (!(await stat(join(home, 'legal'))).isDirectory()) throw new Error(`${component} came without its licences`)
    console.log(`${component}: ${list.length} files, ${Math.round(list.reduce((sum, x) => sum + x.size, 0) / 1e6)} MB, ${left.length} of them fetched now`)
}
