import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// SINGLE=1 builds one self-contained HTML file that opens without a server.
const single = process.env.SINGLE === '1'

/**
 * 6.1: the furniture library (public/library: models and photos) is part of the offline file too. A page opened from the
 * disk may not read files beside it, so every library file is put inside the page as a block of base64 text, which the
 * browser leaves alone until the app asks for it (src/library/store.ts, thumbs.ts).
 */
function libraryInside(): Plugin {
  let out = ''
  return {
    name: 'library-inside',
    apply: 'build',
    enforce: 'post',
    configResolved(c) { out = path.resolve(c.root, c.build.outDir) },
    closeBundle() {
      const page = path.join(out, 'index.html'), dir = path.join(out, 'library')
      if (!fs.existsSync(page) || !fs.existsSync(dir)) return
      const files = (fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort()
      const blocks = files.map((f) => `<script type="text/plain" id="lib:${f.split(path.sep).join('/')}">${fs.readFileSync(path.join(dir, f)).toString('base64')}</script>`)
      const html = fs.readFileSync(page, 'utf8'), at = html.lastIndexOf('</body>')
      fs.writeFileSync(page, `${html.slice(0, at)}${blocks.join('\n')}\n${html.slice(at)}`)
      fs.rmSync(dir, { recursive: true })
      console.log(`library inside the page: ${files.length} files, ${(fs.statSync(page).size / 1e6).toFixed(1)} MB in all`)
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), ...(single ? [viteSingleFile(), libraryInside()] : [])],
  build: {
    outDir: single ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 4000,
    assetsInlineLimit: single ? 100_000_000 : 4096,
  },
})
