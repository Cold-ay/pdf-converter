const fs = require('node:fs/promises');
const path = require('node:path');
const { createReadStream, createWriteStream } = require('node:fs');
const { pipeline } = require('node:stream/promises');
const { createGzip } = require('node:zlib');

async function copy(source, destination) {
    const target = path.join('public', destination);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.cp(source, target, { recursive: true });
}

async function build() {
    await fs.mkdir('public', { recursive: true });
    for (const name of ['styles', 'assets', 'features', 'app.js', 'locales.js', 'i18n.js', 'workspace.js', 'word-export.js', 'google31dfad16bb4cc182.html']) {
        await copy(name, name);
    }
    // The source page also runs directly from GitHub Pages. The compiled site
    // serves the same locked libraries, fonts and codecs from its own origin.
    let html = (await fs.readFile('index.html', 'utf8')).replace('<html lang="en">', '<html lang="en" data-bundled>');
    const scripts = [...html.matchAll(/https:\/\/cdn\.jsdelivr\.net\/npm\/([\w.-]+)@([\d.]+)\/([\w./-]+\.js)/g)];
    for (const [url, pkg, version, file] of scripts) {
        const installed = require(path.resolve('node_modules', pkg, 'package.json')).version;
        if (version !== installed) throw new Error('Mismatched browser dependency: ' + pkg);
        let directory = path.join('vendor', pkg);
        if (pkg === 'pdfjs-dist') {
            directory = path.join(directory, version);
            for (const asset of ['build/pdf.worker.min.js', 'cmaps', 'standard_fonts']) {
                await copy(path.join('node_modules', pkg, asset), path.join(directory, asset));
            }
        }
        const destination = path.join(directory, file);
        await copy(path.join('node_modules', pkg, file), destination);
        html = html.replace(url, './' + destination);
    }
    for (const pkg of [...scripts.map(match => match[1]), 'heic-to', 'tesseract.js']) {
        const directory = path.join('node_modules', pkg);
        for (const file of (await fs.readdir(directory)).filter(name => /^licen[sc]e(\.|$)/i.test(name))) {
            await copy(path.join(directory, file), path.join('vendor/licenses', pkg, file));
        }
    }
    await fs.writeFile('public/index.html', html);
    await copy('node_modules/heic-to/dist/iife/heic-to.js', 'vendor/heic/heic-to.js');
    for (const file of ['tesseract.min.js', 'worker.min.js', 'tesseract.min.js.LICENSE.txt', 'worker.min.js.LICENSE.txt']) {
        await copy('node_modules/tesseract.js/dist/' + file, 'vendor/ocr/' + file);
    }
    for (const file of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'LICENSE']) {
        await copy('node_modules/tesseract.js-core/' + file, 'vendor/ocr/core/' + file);
    }
    for (const lang of ['chi_tra', 'eng']) {
        const name = lang + '.traineddata.gz';
        await copy('node_modules/@tesseract.js-data/' + lang + '/4.0.0_best_int/' + name, 'vendor/ocr/lang/' + name);
    }
    const pkg = path.dirname(require.resolve('@matbee/libreoffice-converter/package.json'));
    const version = require(path.join(pkg, 'package.json')).version;
    const dest = path.join('office', version);
    await copy(path.join(pkg, 'dist/browser.worker.global.js'), path.join(dest, 'writer.js'));
    for (const name of ['soffice.js', 'soffice.worker.js']) {
        await copy(path.join(pkg, 'wasm', name), path.join(dest, name));
    }
    for (const name of ['soffice.wasm', 'soffice.data']) {
        await pipeline(createReadStream(path.join(pkg, 'wasm', name)), createGzip(),
            createWriteStream(path.join('public', dest, name + '.gz')));
    }
}
build().catch(err => { console.error(err); process.exitCode = 1; });
