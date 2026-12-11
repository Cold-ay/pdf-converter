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
    const html = await fs.readFile('index.html', 'utf8');
    const scripts = [...html.matchAll(/src="\.\/vendor\/([\w.-]+)\/([^"]+)"/g)];
    // A rebuild must not publish obsolete versions of document parsers.
    await fs.rm(path.join('public', 'vendor'), { recursive: true, force: true });
    for (const [, pkg, asset] of scripts) {
        let file = asset;
        if (pkg === 'pdfjs-dist') {
            const [version, ...parts] = asset.split('/');
            if (version !== require('pdfjs-dist/package.json').version) throw new Error('PDF.js version mismatch');
            file = parts.join('/');
            for (const extra of ['build/pdf.worker.min.mjs', 'cmaps', 'standard_fonts']) {
                await copy(path.join('node_modules', pkg, extra), path.join('vendor', pkg, version, extra));
            }
        }
        await copy(path.join('node_modules', pkg, file), path.join('vendor', pkg, asset));
    }
    for (const pkg of [...scripts.map(match => match[1]), 'heic-to', 'tesseract.js']) {
        const directory = path.join('node_modules', pkg);
        for (const file of (await fs.readdir(directory)).filter(name => /^licen[sc]e(\.|$)/i.test(name))) {
            await copy(path.join(directory, file), path.join('vendor/licenses', pkg, file));
        }
    }
    await copy('index.html', 'index.html');
    await copy('node_modules/heic-to/dist/csp/heic-to.min.js', 'vendor/heic/heic-to.mjs');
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
    // The branch-based GitHub Pages site serves these exact files at ./vendor/.
    if (process.argv.includes('--sync-pages-vendor')) {
        await fs.rm('vendor', {recursive:true, force:true});
        await fs.cp('public/vendor', 'vendor', {recursive:true});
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
