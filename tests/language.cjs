const {launchChromium, observePrivacy} = require('./browser.cjs');
const { webkit, devices } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { PDFDocument } = require('pdf-lib');
const { withSite } = require('./server.cjs');

const fixture = name => path.join(__dirname, 'fixtures', name);
async function test(url) {
    const useWebKit = process.env.TEST_BROWSER === 'webkit';
    const browser = useWebKit ? await webkit.launch() : await launchChromium();
    try {
        for (const mobile of [false, true]) {
            const context = await browser.newContext({
                ...(mobile ? devices['iPhone 13'] : { viewport: { width: 1280, height: 900 } }),
                locale: mobile ? 'zh-HK' : 'en-US'
            });
            try {
                const page = await context.newPage();
                observePrivacy(page);
                const errors = [];
                page.on('pageerror', e => errors.push(e.message));
                await page.addInitScript(() => { window.showSaveFilePicker = undefined; });
                await page.goto(url + '/#split-pdf');
                const language = code => page.locator('[data-language="' + code + '"]').click();
                await page.locator('#tab-split-pdf').waitFor({ state: 'attached' });
                assert.equal(await page.locator('html').getAttribute('lang'), mobile ? 'zh-Hant' : 'en');
                await language('zh-Hant');
                assert.equal(await page.title(), 'PDF 拆頁 · FileBench');
                assert.equal(await page.locator('.wordmark').textContent(), 'FileBench');
                assert.equal(await page.locator('.wordmark').getAttribute('aria-label'), 'FileBench 首頁');
                if (mobile) await page.locator('#mobile-tools').click();
                await page.locator('#tool-query').fill('拆頁');
                assert.equal(await page.locator('#tab-split-pdf').isVisible(), true);
                await language('en');
                assert.equal(await page.locator('#tool-query').inputValue(), '拆頁');
                assert.equal(await page.locator('#tab-split-pdf').textContent(), 'Split PDF');
                if (mobile) await page.locator('#mobile-tools').click();
                await page.locator('#file-input').setInputFiles(fixture('layout-word.pdf'));
                await page.locator('#split-range').fill('99');
                await language('zh-Hant');
                assert.equal(await page.locator('#split-range').inputValue(), '99');
                assert.match(await page.locator('#split-count').textContent(), /介乎 1 至 4/);
                assert.match(await page.locator('#split-source').textContent(), /layout-word\.pdf · 共 4 頁/);
                await page.locator('#split-range').fill('4, 1');
                await page.locator('#split-start').click();
                await page.locator('#single-download-btn').waitFor();
                assert.equal(await page.locator('#result-meta').innerText(), '已擷取 2 頁，原檔共 4 頁');
                await language('en');
                assert.equal(await page.locator('#result-meta').innerText(), '2 of 4 pages extracted');
                const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#single-download-btn').click()]);
                assert.equal(download.suggestedFilename(), 'layout-word-pages.pdf');
                assert.equal((await PDFDocument.load(await fs.readFile(await download.path()))).getPageCount(), 2);
                await language('zh-Hant');
                await page.reload();
                await page.locator('#tab-split-pdf').waitFor({ state: 'attached' });
                assert.equal(await page.locator('#mode-title').innerText(), 'PDF 拆頁');
                await page.goto(url + '/#excel-to-pdf');
                await page.locator('#file-input').setInputFiles(fixture('wide.xlsx'));
                await page.locator('#excel-orientation').selectOption('Landscape');
                assert.match(await page.locator('#excel-orientation option:checked').innerText(), /橫向/);
                await page.locator('#excel-sheet').selectOption({ label: 'Wide table' });
                await language('en');
                assert.equal(await page.locator('#excel-sheet option:checked').innerText(), 'Wide table');
                assert.equal(await page.locator('#excel-orientation').inputValue(), 'Landscape');
                await page.goto(url + '/#compare-pdf');
                await page.locator('#file-input').setInputFiles(fixture('layout-word.pdf'));
                await page.locator('#reference-file').setInputFiles(fixture('layout-word.pdf'));
                await language('zh-Hant');
                assert.match(await page.locator('#compare-staging .file-caption').innerText(), /layout-word.pdf/);
                await page.locator('#compare-start').click();
                await page.locator('#comparison-result').waitFor();
                assert.match(await page.locator('#comparison-summary').innerText(), /共 4 頁，其中 0 頁有差異/);
                await page.locator('#compare-page').selectOption('2');
                await language('en');
                assert.equal(await page.locator('#compare-page option:checked').innerText(), 'Page 3 · Match');
                await page.goto(url + '/#encrypt-pdf');
                const file = await fs.readFile(fixture('layout-word.pdf'));
                // A filename equal to a UI key must never be translated.
                await page.locator('#file-input').setInputFiles({ name: 'Copy text', mimeType:'application/pdf', buffer:file });
                await page.locator('#encrypt-pw').fill('secret');
                await page.locator('#encrypt-start-btn').click();
                await language('zh-Hant');
                assert.equal(await page.locator('#encrypt-pw-error').innerText(), '兩次輸入的密碼不一致。');
                assert.equal(await page.locator('#encrypt-file-name').innerText(), 'Copy text');
                assert.equal(await page.locator('#encrypt-pw').inputValue(), 'secret');
                await page.goto(url + '/#ocr');
                await page.locator('#ocr-language').selectOption('eng');
                await language('en');
                await language('zh-Hant');
                assert.equal(await page.locator('#ocr-language').inputValue(), 'eng');
                // Pause the next file read so cached workers cannot finish before the clicks.
                await page.goto(url + '/#pdf-to-text');
                await page.evaluate(() => {
                    const read = File.prototype.arrayBuffer;
                    const gate = new Promise(resolve => { window.resumeTestFileRead = resolve; });
                    File.prototype.arrayBuffer = async function () {
                        delete File.prototype.arrayBuffer;
                        await gate;
                        return read.call(this);
                    };
                });
                try {
                    await page.locator('#file-input').setInputFiles(fixture('layout-word.pdf'));
                    await page.locator('#processing-state').waitFor();
                    await language('en');
                    assert.equal(await page.locator('#status-text').innerText(), 'Reading your file…');
                    await language('zh-Hant');
                    assert.equal(await page.locator('#status-text').innerText(), '正在讀取檔案…');
                } finally { await page.evaluate(() => window.resumeTestFileRead()); }
                await page.locator('#text-preview').waitFor();
                assert.match(await page.locator('#text-preview').inputValue(), /Landscape section/);
                assert.equal(await page.locator('#text-summary').innerText(), '每頁均有可選取的文字。');
                if (mobile) await page.setViewportSize({ width:320, height:680 });
                const bounds = await page.locator('.language-switch').boundingBox();
                assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width);
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
                // Returning visitors on the same origin keep their pre-rename preference.
                const legacyLanguage = mobile ? 'en' : 'zh-Hant';
                await page.evaluate(value => {
                    localStorage.removeItem('filebench.language');
                    localStorage.setItem('universal-converter.language', value);
                }, legacyLanguage);
                await page.reload();
                await page.locator('#tab-pdf-to-text').waitFor({ state: 'attached' });
                assert.equal(await page.locator('html').getAttribute('lang'), legacyLanguage);
                assert.deepEqual(errors, []);
                console.log('PASS ' + (mobile ? 'mobile' : 'desktop') + ' language detection, switching, persistence, localized results and retained files/settings');
            } finally { await context.close(); }
        }
    } finally { await browser.close(); }
}
withSite(test).catch(error => { console.error(error); process.exitCode = 1; });
