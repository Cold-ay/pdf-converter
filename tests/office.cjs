const { chromium, webkit } = require('playwright');
const { PDFDocument } = require('pdf-lib');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '../public');
const headers = require('../vercel.json').headers;
function serve(req, res) {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const filename = path.join(root, pathname === '/' ? 'index.html' : pathname);
    if (!filename.startsWith(root + '/') || !fs.existsSync(filename) || !fs.statSync(filename).isFile()) {
        res.writeHead(404).end(); return;
    }
    res.setHeader('Content-Type', filename.endsWith('.html') ? 'text/html' : filename.endsWith('.css') ? 'text/css' : 'text/javascript');
    for (const { source, headers: values } of headers) {
        if (new RegExp('^' + source + '$').test(pathname)) {
            for (const { key, value } of values) res.setHeader(key, value);
        }
    }
    fs.createReadStream(filename).pipe(res);
}
async function test() {
    const server = http.createServer(serve);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    let browser;
    try {
        browser = process.env.TEST_BROWSER === 'webkit'
            ? await webkit.launch()
            : await chromium.launch({ executablePath: process.env.CHROME_PATH });
        const page = await browser.newPage();
        page.on('pageerror', e => console.error(e.message));
        page.on('requestfailed', req => console.warn(req.url(), req.failure()?.errorText));
        await page.addInitScript(() => { window.showSaveFilePicker = undefined; });
        await page.goto(process.env.TEST_URL || 'http://127.0.0.1:' + server.address().port);
        await page.getByRole('button', { name: 'Word to PDF', exact: true }).click();
        assert.equal(await page.locator('#word-engine').inputValue(), 'writer');
        if (process.env.TEST_FONTS) {
            await page.locator('#word-fonts').setInputFiles(JSON.parse(process.env.TEST_FONTS));
        }
        const failure = new Promise((_, reject) => page.on('dialog', async d => {
            const message = d.message(); await d.dismiss(); reject(new Error(message));
        }));
        await Promise.race([failure, (async () => {
            await page.locator('#file-input').setInputFiles(path.join(__dirname, 'fixtures/layout.docx'));
            await page.locator('#single-download-btn').waitFor({ timeout: 200000 });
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
            console.log('Downloaded four-page PDF with Word reference page sizes');
        })()]);
    } finally { await browser?.close(); server.close(); }
}
test().catch(e => { console.error(e); process.exitCode = 1; });
