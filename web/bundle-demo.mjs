import { mkdir, readFile, writeFile } from 'node:fs/promises'

const read = path => readFile(path, 'utf8')
const page = await read('dist/index.html')
const script = /<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/
const style = /<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+\.css)">/
if (!script.test(page) || !style.test(page)) throw new Error('Unexpected Vite entry layout')
const js = await read('dist/' + page.match(script)[1])
const css = await read('dist/' + page.match(style)[1])
if (css.includes('url(./') || /<\/style/i.test(css)) throw new Error('Expected self-contained CSS')

const notices = []
for (const dependency of ['vue', '@lucide/vue', '@fontsource-variable/manrope']) {
  const license = await read('node_modules/' + dependency + '/LICENSE')
  notices.push(dependency + '\n\n' + license.trim())
}
const licenses = notices.join('\n\n').replaceAll('\r\n', '\n')
const html = page
  .replace(script, () => '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script>')
  .replace(style, () => '<style>' + css + '</style>')
  .replace('</body>', () => '<script type="text/plain" id="third-party-notices">\n' + licenses + '\n</script>\n  </body>')
if (html.includes('./assets/')) throw new Error('External assets remain')
await mkdir('../docs', { recursive: true })
await writeFile('../docs/inbox.html', html)
await import('./chat/build.cjs')
