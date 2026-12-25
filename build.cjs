// Build the entire game from source. No network access or npm packages required.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { inflateSync } = require('node:zlib');

process.chdir(__dirname);
const read = file => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const frame = read('src/frame.html');
const library = read('vendor/three.r160.min.js');
const game = ['main.js', 'crash.js', 'passenger.js']
  .map(name => read('src/' + name))
  .concat('boot()')
  .join('\n');

// Sanity-check the dimensions of the textures before embedding the compressed data.
const sizes = { cloud: 256 * 256 * 64 * 2, detail: 64 ** 3, terrain: 1024 ** 2 * 4 };
const fields = {};
for (const [name, expected] of Object.entries(sizes)) {
  const data = fs.readFileSync('assets/' + name + '.deflate');
  if (inflateSync(data, { maxOutputLength: expected }).length !== expected) {
    throw new Error('Unexpected texture size for ' + name);
  }
  fields[name] = data.toString('base64');
}

function script(code, filename) {
  const safe = code.replace(/<\/script/gi, '<\\/script');
  new vm.Script(safe, { filename });
  return '<script>\n' + safe + '\n</script>';
}
const scripts = [
  script(library, 'three.r160.min.js'),
  script('const BIN=' + JSON.stringify(fields), 'textures.js'),
  script(game, 'aurelia.js'),
].join('');
const marker = '<!--SCRIPTS-->';
if (frame.split(marker).length !== 2) throw new Error('Expected one script placeholder');
const html = frame.replace(marker, () => scripts);
if (/<script\b[^>]*\bsrc=|<link\b[^>]*\bhref=["']https?:/i.test(html)) {
  throw new Error('The offline game must not load external scripts or styles.');
}
fs.mkdirSync('docs', { recursive: true });
const output = path.join('docs', 'index.html');
fs.writeFileSync(output, html);
console.log('Built ' + output + ' (' + Buffer.byteLength(html) + ' bytes).');
