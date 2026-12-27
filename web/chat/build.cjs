// Keep the chat and the inbox independent so both pages can run over file://.
const { readFileSync: read, writeFileSync: write, mkdirSync } = require('node:fs')
const path = require('node:path')
const source = (file) => read(path.join(__dirname, file), 'utf8').trim()
const docs = path.resolve(__dirname, '../../docs')
const fontRoot = path.resolve(__dirname, '../node_modules/@fontsource-variable/manrope')
const font = read(path.join(fontRoot, 'files/manrope-latin-wght-normal.woff2')).toString('base64')
const parts = {
  style: source('desk.css').replace('FONT_WOFF2', font),
  scene: source('post.svg').replace('<!--bird-->', () => source('bird.svg')),
  license: read(path.join(fontRoot, 'LICENSE'), 'utf8').trim(),
  engine: source('chat-engine.cjs'),
  catalog: JSON.stringify(JSON.parse(source('handoff.json'))),
  script: source('desk.js'),
}
const page = source('desk.html').replace(/%%(\w+)%%/g, (_, key) => {
  if (!Object.hasOwn(parts, key)) throw Error('Unknown template placeholder ' + key)
  return parts[key].replace(/<\/script/gi, '<\\/script')
})
if (/%%\w+%%|FONT_WOFF2|<!--bird-->|[\uFFFD]/.test(page)) throw Error('Check chat assets')
mkdirSync(docs, { recursive: true })
write(path.join(docs, 'index.html'), page + '\n')
