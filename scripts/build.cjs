const fs = require('node:fs/promises');
const path = require('node:path');
const { createReadStream, createWriteStream } = require('node:fs');
const { pipeline } = require('node:stream/promises');
const { createGzip } = require('node:zlib');

async function build() {
    const pkg = path.dirname(require.resolve('@matbee/libreoffice-converter/package.json'));
    const version = require(path.join(pkg, 'package.json')).version;
    const dest = path.join('public', 'office', version);
    await fs.mkdir(dest, { recursive: true });
    await fs.mkdir('public/styles', { recursive: true });
    await fs.copyFile('styles/app.css', 'public/styles/app.css');
    for (const name of ['index.html', 'word-export.js', 'google31dfad16bb4cc182.html']) {
        await fs.copyFile(name, path.join('public', name));
    }
    await fs.copyFile(path.join(pkg, 'dist/browser.worker.global.js'), path.join(dest, 'writer.js'));
    for (const name of ['soffice.js', 'soffice.worker.js']) {
        await fs.copyFile(path.join(pkg, 'wasm', name), path.join(dest, name));
    }
    for (const name of ['soffice.wasm', 'soffice.data']) {
        await pipeline(createReadStream(path.join(pkg, 'wasm', name)), createGzip(),
            createWriteStream(path.join(dest, name + '.gz')));
    }
}
build().catch(err => { console.error(err); process.exitCode = 1; });
