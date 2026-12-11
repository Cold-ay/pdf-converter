const {launchChromium, observePrivacy} = require('./browser.cjs');
const { webkit } = require('playwright');
const { PDFDocument } = require('pdf-lib');
const fs = require('node:fs');
const path = require('node:path');
const { withSite } = require('./server.cjs');
const assert = require('node:assert/strict');

async function test(url) {
    let browser;
    try {
        browser = process.env.TEST_BROWSER === 'webkit'
            ? await webkit.launch()
            : await launchChromium();
        const page = await browser.newPage();
        observePrivacy(page);
        page.on('pageerror', e => console.error(e.message));
        page.on('requestfailed', req => console.warn(req.url(), req.failure()?.errorText));
        await page.addInitScript(() => { window.showSaveFilePicker = undefined; });
        await page.goto(url);
        await page.locator('#tab-word-to-pdf').click();
        assert.equal(await page.locator('#word-engine').inputValue(), 'writer');
        if (process.env.TEST_FONTS) {
            await page.locator('#word-fonts').setInputFiles(JSON.parse(process.env.TEST_FONTS));
        }
        const failure = new Promise((_, reject) => page.on('dialog', async d => {
            const message = d.message(); await d.dismiss(); reject(new Error(message));
        }));
        await Promise.race([failure, (async () => {
            await page.locator('#file-input').setInputFiles(path.join(__dirname, 'fixtures/layout.docx'));
            await page.locator('#single-download-btn, #workspace-error').filter({ visible: true }).first().waitFor({ timeout: 200000 });
            if (await page.locator('#workspace-error').isVisible()) throw Error(await page.locator('#workspace-error').textContent());
            const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#single-download-btn').click()]);
            assert.equal(download.suggestedFilename(), 'layout.pdf');
            const output = path.resolve(__dirname, '../test-results/office.pdf');
            fs.mkdirSync(path.dirname(output), { recursive: true });
            await download.saveAs(output);
            const pdf = await PDFDocument.load(fs.readFileSync(output));
            assert.deepEqual(pdf.getPages().map(p => [Math.round(p.getWidth()), Math.round(p.getHeight())]),
                [[612,792],[612,792],[612,792],[792,612]]);
            const pageText = await page.evaluate(async base64 => {
                const data = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
                const doc = await pdfjsLib.getDocument({ data, isEvalSupported: false }).promise;
                try {
                    const pages = [];
                    for (let n = 1; n <= doc.numPages; n++) {
                        const content = await (await doc.getPage(n)).getTextContent();
                        pages.push(content.items.map(item => item.str).join(' ').replace(/\s+/g, ' '));
                    }
                    return pages;
                } finally { await doc.destroy(); }
            }, fs.readFileSync(output).toString('base64'));
            const paragraphIds = pageText.map(t => [...t.matchAll(/Paragraph (\d+)/g)].map(match => Number(match[1])));
            const sequence = (start, end) => Array.from({length:end-start+1}, (_, i) => start+i);
            assert.deepEqual(paragraphIds, [sequence(1,27),sequence(28,58),sequence(59,64),[]]);
            assert.ok(pageText.every(text => text.includes('FORMAT CHECK') && text.includes('Sample footer')));
            assert.match(pageText[0], /Word layout comparison/);
            assert.match(pageText[0], /123\.45/);
            assert.match(pageText[3], /Landscape section/);
            await page.locator('#compare-word').click();
            assert.match(await page.locator('#compare-source').textContent(), /layout.pdf/);
            await page.locator('#reference-file').setInputFiles({ name: 'invalid.pdf', mimeType: 'application/pdf', buffer: Buffer.from('invalid') });
            await page.locator('#compare-start').click();
            await page.locator('#workspace-error').waitFor();
            assert.equal(await page.locator('#compare-staging').isVisible(), true);
            await page.locator('#reference-file').setInputFiles(path.join(__dirname, 'fixtures/layout-word.pdf'));
            await page.locator('#compare-start').click();
            await page.locator('#comparison-result').waitFor();
            assert.match(await page.locator('#comparison-summary').textContent(), /of 4 pages differ/);
            assert.equal(await page.locator('#single-download-btn').isVisible(), true);
            console.log('PASS four-page Word export, reference comparison, invalid-reference retry and preserved download');
        })()]);
    } finally { await browser?.close(); }
}
withSite(test).catch(e => { console.error(e); process.exitCode = 1; });
