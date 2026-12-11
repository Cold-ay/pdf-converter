const {launchChromium, observePrivacy} = require('./browser.cjs');
const { webkit, devices } = require('playwright');
const { PDFDocument } = require('pdf-lib');
const JSZip = require('jszip');
const path = require('node:path');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
const { withSite } = require('./server.cjs');
const fixture = name => path.join(__dirname, 'fixtures', name);
const artifacts = path.join(__dirname, '../test-results');

async function test(url) {
    const mobileWebKit = process.env.TEST_BROWSER === 'webkit';
    const browser = mobileWebKit ? await webkit.launch() : await launchChromium();
    try {
        const page = await browser.newPage(mobileWebKit ? devices['iPhone 13'] : { viewport: { width: 1360, height: 900 } });
        observePrivacy(page);
        page.setDefaultTimeout(15000);
        const errors = [];
        page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
        await page.addInitScript(() => { window.showSaveFilePicker = undefined; });
        await page.goto(url);
        await page.locator('#tab-pdf-to-img').waitFor({ state: 'attached' });
        await fs.mkdir(artifacts, { recursive: true });
        if (!mobileWebKit) await page.screenshot({ path: path.join(artifacts, 'desktop.png') });
        async function tool(id) {
            const button = page.locator('#tab-' + id);
            if (!(await button.isVisible())) await page.locator('#mobile-tools').click();
            await button.click();
        }
        async function pick(file) { await page.locator('#file-input').setInputFiles(file); }
        async function ready(selector) {
            await page.locator(selector + ', #workspace-error').filter({ visible: true }).first().waitFor({ timeout: 220000 });
            if (await page.locator('#workspace-error').isVisible()) throw Error(await page.locator('#workspace-error').textContent());
        }
        async function download() {
            await ready('#single-download-btn');
            const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#single-download-btn').click()]);
            return { name: file.suggestedFilename(), bytes: await fs.readFile(await file.path()) };
        }
        async function textPages(bytes) {
            return page.evaluate(async encoded => {
                const doc = await pdfjsLib.getDocument({ data: Uint8Array.from(atob(encoded), c => c.charCodeAt(0)), isEvalSupported: false }).promise;
                try {
                    const pages = [];
                    for (let i = 1; i <= doc.numPages; i++) {
                        const p = await doc.getPage(i);
                        pages.push((await p.getTextContent()).items.map(item => item.str).join(' '));
                    }
                    return pages;
                } finally { await doc.destroy(); }
            }, Buffer.from(bytes).toString('base64'));
        }

        if (!process.env.TEST_SECTION || process.env.TEST_SECTION === 'documents') {
            await page.locator('#tool-query').fill('searchable');
            assert.equal(await page.locator('#tab-ocr').isVisible(), true);
            assert.equal(await page.locator('#tab-merge-pdf').isVisible(), false);
            await page.locator('#tool-query').fill('');
            await page.locator('#sample-button').click();
            await ready('#gallery-grid img');
            await page.locator('#workspace-main[aria-busy=true]').waitFor({state:'hidden'});
            assert.equal(await page.locator('#gallery-grid img').count(), 2);
            await tool('split-pdf');
            await pick(fixture('layout-word.pdf'));
            await ready('#split-range');
            await page.locator('#split-range').fill('1, 99');
            assert.equal(await page.locator('#split-start').isDisabled(), true);
            await page.locator('#split-range').fill('4, 1–2, 1');
            await page.locator('#split-start').click();
            const split = await download();
            const pages = (await PDFDocument.load(split.bytes)).getPages();
            assert.deepEqual(pages.map(p => [p.getWidth(),p.getHeight()]), [[792,612],[612,792],[612,792]]);
            assert.match((await textPages(split.bytes))[0], /Landscape section/);
            await tool('pdf-to-text');
            await pick(fixture('scan.pdf'));
            const txt = await download();
            assert.equal(txt.name, 'scan.txt');
            assert.match(txt.bytes.toString(), /\f[\s\S]*Existing searchable page/);
            assert.match(await page.locator('#text-summary').textContent(), /pages 1\b/);
            await tool('compare-pdf');
            await pick(fixture('layout-word.pdf'));
            await page.locator('#reference-file').setInputFiles(fixture('layout-word.pdf'));
            await page.locator('#compare-start').click();
            await ready('#comparison-result');
            assert.match(await page.locator('#comparison-summary').textContent(), /^0 of 4/);
            await tool('compare-pdf');
            await pick({ name: split.name, mimeType: 'application/pdf', buffer: split.bytes });
            await page.locator('#reference-file').setInputFiles(fixture('layout-word.pdf'));
            await page.locator('#compare-start').click();
            await ready('#comparison-result');
            assert.match(await page.locator('#comparison-summary').textContent(), /^4 of 4/);
            assert.match(await page.locator('#compare-page option').last().textContent(), /Reference only/);
            await page.locator('#compare-view').selectOption('difference');
            await page.locator('#compare-page').selectOption('3');
            assert.match(await page.locator('#compare-details').textContent(), /Converted: no page/);
            await page.locator('#compare-view').selectOption('overlay');
            await page.locator('#compare-opacity').fill('75');
            console.log('PASS sample PDF, ordered extraction, text download, missing pages, matching and changed layouts');
        }

        if (!process.env.TEST_SECTION || process.env.TEST_SECTION === 'heic') {
            await tool('heic');
            await pick(fixture('portrait.heic'));
            await page.locator('#merge-start-btn').click();
            const jpg = await download();
            assert.equal(jpg.name, 'portrait.jpg');
            const decoded = await page.evaluate(async encoded => {
                const data = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
                const image = await createImageBitmap(new Blob([data], { type:'image/jpeg' }));
                const canvas = document.createElement('canvas');
                canvas.width = image.width; canvas.height = image.height;
                const ctx = canvas.getContext('2d'); ctx.drawImage(image,0,0);
                return [image.width, image.height, ...ctx.getImageData(10,10,1,1).data];
            }, jpg.bytes.toString('base64'));
            assert.deepEqual(decoded.slice(0,2), [96,172]);
            assert.ok(decoded[3] > decoded[2] * 2, 'teal top marker');
            const photo = await fs.readFile(fixture('portrait.heic'));
            const batch = ['A.heic','B.heic'].map(name => ({ name, mimeType: 'image/heic', buffer: photo }));
            await tool('heic');
            await pick(batch);
            await page.getByRole('button', { name: 'Move B.heic up' }).click();
            await page.locator('#merge-start-btn').click();
            const zip = await JSZip.loadAsync((await download()).bytes);
            assert.deepEqual(Object.keys(zip.files), ['1-B.jpg', '2-A.jpg']);
            await tool('heic');
            await page.locator('#heic-format').selectOption('pdf');
            await pick(batch);
            await page.locator('#merge-start-btn').click();
            const doc = await PDFDocument.load((await download()).bytes);
            assert.deepEqual(doc.getPages().map(p=>[p.getWidth(),p.getHeight()]), [[72,129],[72,129]]);
            console.log('PASS real HEIC orientation, JPEG, reordered ZIP and multipage PDF');
        }

        if (!process.env.TEST_SECTION || process.env.TEST_SECTION === 'excel') {
            await tool('excel-to-pdf');
            await pick(fixture('wide.xlsx'));
            await ready('#excel-sheet');
            assert.deepEqual(await page.locator('#excel-sheet option').allTextContents(), ['All visible worksheets','Summary','Wide table']);
            await page.locator('#excel-sheet').selectOption({ label: 'Wide table' });
            await page.locator('#excel-orientation').selectOption('Landscape');
            await page.locator('#excel-start').click();
            const excel = await download();
            await fs.writeFile(path.join(artifacts, 'workbook.pdf'), excel.bytes);
            const doc = await PDFDocument.load(excel.bytes);
            assert.ok(doc.getPageCount() >= 2);
            assert.ok(doc.getPages().every(p => p.getWidth() > p.getHeight()));
            const pages = await textPages(excel.bytes);
            assert.ok(pages.every(text => text.includes('Row') && text.includes('LASTCOLUMN')), 'both edges printed on each page');
            assert.match(pages.join(' '), /LASTCOLUMN 111/);
            assert.match(pages.join(' '), /314/);
            assert.doesNotMatch(pages.join(' '), /Overview only|Hidden sheet sentinel/);
            console.log('PASS selected worksheet, cross-sheet formula, width fit, vertical pagination and landscape');
        }
        if (!process.env.TEST_SECTION || process.env.TEST_SECTION === 'ocr') {
            await tool('ocr');
            await pick(fixture('scan.pdf'));
            const output = await download();
            await fs.writeFile(path.join(artifacts, 'ocr.pdf'), output.bytes);
            const text = await textPages(output.bytes);
            assert.equal(text.length, 2);
            assert.match(text[0], /4286/);
            assert.match(text[0].replace(/\s/g,''), /香港中文大學/);
            assert.match(text[1], /Existing searchable page/);
            assert.match(await page.locator('#result-meta').textContent(), /1 page recognized · 1 already had text/);
            console.log('PASS bilingual OCR, original searchable page and page count');
        }
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(url + '/#pdf-to-img');
        await page.locator('#pick-files').waitFor();
        await page.screenshot({ path: path.join(artifacts, 'mobile.png'), fullPage: true });
        await page.locator('#mobile-tools').click();
        await tool('split-pdf');
        assert.equal(await page.locator('h1').innerText(),'Split PDF');
        assert.equal(await page.locator('#mobile-tools').getAttribute('aria-expanded'),'false');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await page.locator('#sample-button').click();
        await ready('#split-range');
        await page.locator('#split-range').fill('2');
        await page.locator('#split-start').click();
        assert.equal((await PDFDocument.load((await download()).bytes)).getPageCount(),1);
        assert.deepEqual(errors, []);
        console.log('PASS mobile navigation, no horizontal overflow and real download');
    } finally { await browser.close(); }
}
withSite(test).catch(error => { console.error(error); process.exitCode = 1; });
