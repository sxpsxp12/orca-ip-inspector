import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const [compiled, source, output, previewFixture] = process.argv.slice(2)
async function bundle(entry) {
  const names = ['model', 'icons', 'appearance', 'scrollbar', 'view', entry]
  if (entry === 'main') names.push('bridge')
  const modules = await Promise.all(names.map(async name => {
    const source = await readFile(join(compiled, name + '.js'), 'utf8')
    return `${JSON.stringify('./' + name + '.js')}: function(module, exports, require) {\n${source}\n}`
  }))
  const script = `(() => {
  const modules = { ${modules.join(',\n')} };
  const cache = Object.create(null);
  function require(name) {
    if (cache[name]) return cache[name].exports;
    if (!Object.hasOwn(modules, name)) throw Error('Unknown local module');
    const module = { exports: {} };
    cache[name] = module;
    modules[name](module, module.exports, require);
    return module.exports;
  }
  require('./${entry}.js');
})();`.replace(/<\/script/gi, '<\\/script')
  return script
}

const hash = (source) => createHash('sha256').update(source).digest('base64')

const template = await readFile(join(source, 'index.html'), 'utf8')
const style = await readFile(join(source, 'style.css'), 'utf8')
function render(script, extraStyle = '', connections = "'none'") {
  const policy = `default-src 'none'; script-src 'sha256-${hash(script)}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; connect-src ${connections}`
  return template
    .replace('<!-- DASHBOARD_POLICY -->', () => `<meta name="referrer" content="no-referrer">
  <meta http-equiv="Content-Security-Policy" content="${policy}">`)
    .replace('<!-- DASHBOARD_STYLE -->', () => `<style>\n${style}\n${extraStyle}</style>`)
    .replace('<!-- DASHBOARD_SCRIPT -->', () => `<script>${script}</script>`)
}

const index = render(await bundle('main'))
const portableStyle = await readFile(join(source, 'portable.css'), 'utf8')
const portable = render(await bundle('portable'), portableStyle, "'self'")
await mkdir(output, { recursive: true })
await writeFile(join(output, 'index.html'), index)
await writeFile(join(output, 'portable.html'), portable)

if (previewFixture) {
  const fixture = (await readFile(previewFixture, 'utf8')).replace(/<\/script/gi, '<\\/script')
  const preview = index
    .replace('<title>IP 检测</title>', '<title>IP 检测 · 合成数据预览</title>')
    .replace('script-src ', `script-src 'sha256-${hash(fixture)}' `)
    .replace('<script>', () => `<script>${fixture}</script>\n  <script>`)
  await writeFile(join(output, 'preview.html'), preview)
}
