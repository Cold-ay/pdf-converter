const {launchChromium, observePrivacy} = require('./browser.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { PDFDocument, degrees } = require('pdf-lib');
const { webkit, devices } = require('playwright');
const { withSite } = require('./server.cjs');

async function sampleDocument() {
    const pdf = await PDFDocument.create();
    for (const [i, angle] of [0, 90, 180, 270].entries()) {
        const p = pdf.addPage([360, 260]);
        p.setCropBox(30, 20, 300, 200);
        p.setRotation(degrees(angle));
        p.drawText('Original ' + (i + 1), {x: 125, y: 135, size: 14});
    }
    return Buffer.from(await pdf.save());
}

async function test(url) {
    const phone = process.env.TEST_BROWSER === 'webkit';
    const browser = phone ? await webkit.launch() : await launchChromium();
    const output = path.resolve(__dirname, '../test-results');
    await fs.mkdir(output, {recursive: true});
    try {
        const page = await browser.newPage(phone ? {...devices['iPhone 13'], locale: 'zh-HK'} : {viewport: {width: 1280, height: 900}, locale: 'en-US'});
        observePrivacy(page);
        const errors = [];
        page.on('pageerror', err => errors.push(err.message));
        await page.addInitScript(() => { window.showSaveFilePicker = undefined; });
        await page.goto(url + (phone ? '/#pdf-to-img' : '/#scan-pdf'));
        if (phone) await page.locator('#mobile-scan').click();
        async function tool(id) {
            if (!await page.locator('#tab-' + id).isVisible()) await page.locator('#mobile-tools').click();
            await page.locator('#tab-' + id).click();
        }
        async function download(name) {
            await page.locator('#single-download-btn').waitFor();
            const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#single-download-btn').click()]);
            assert.equal(d.suggestedFilename(), name);
            const bytes = await fs.readFile(await d.path());
            await fs.writeFile(path.join(output, (phone ? 'phone-' : '') + name), bytes);
            return bytes;
        }
        async function render(bytes) {
            return page.evaluate(async base64 => {
                const doc = await pdfjsLib.getDocument({ data:Uint8Array.from(atob(base64), c => c.charCodeAt(0)), isEvalSupported: false }).promise;
                try {
                    const result = [];
                    for (let i = 1; i <= doc.numPages; i++) {
                        const p = await doc.getPage(i);
                        const v = p.getViewport({scale:1});
                        const c = document.createElement('canvas');
                        c.width = Math.round(v.width); c.height = Math.round(v.height);
                        const ctx = c.getContext('2d');
                        await p.render({canvasContext:ctx, viewport:v}).promise;
                        const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
                        let red = 0, left = c.width, top = c.height, right = -1, bottom = -1;
                        for (let j = 0; j < pixels.length; j += 4) {
                            if (pixels[j] > pixels[j+1] + 25 && pixels[j] > pixels[j+2] + 25) {
                                const x = (j/4) % c.width, y = Math.floor(j/4/c.width);
                                left = Math.min(left,x); right = Math.max(right,x);
                                top = Math.min(top,y); bottom = Math.max(bottom,y); red++;
                            }
                        }
                        const text = (await p.getTextContent()).items.filter(t => t.str).map(t => ({
                            str:t.str, xy:v.convertToViewportPoint(t.transform[4],t.transform[5]), width:t.width
                        }));
                        const center = [...ctx.getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data];
                        result.push({width:c.width, height:c.height, text, red, left, right, top, bottom, center});
                    }
                    return result;
                } finally { await doc.destroy(); }
            }, bytes.toString('base64'));
        }
        const input = (name, buffer, mimeType='application/pdf') => ({name, mimeType, buffer});
        const imgs = await page.evaluate(() => {
            return [false, true].map(solid => {
                const c = document.createElement('canvas'); c.width = 240; c.height = 360;
                const ctx = c.getContext('2d');
                ctx.fillStyle = solid ? '#fff' : '#ec071a'; ctx.fillRect(0,0,c.width,c.height);
                if (solid) {
                    ctx.fillStyle = '#111'; ctx.font = 'bold 28px sans-serif'; ctx.fillText('Market receipt', 14, 48);
                    ctx.font = '20px sans-serif'; ctx.fillText('Apples   12.00', 16, 92); ctx.fillText('Total   12.00', 16, 124);
                    ctx.fillStyle = '#16a337'; ctx.fillRect(100,160,40,40);
                }
                if (!solid) { ctx.fillStyle = '#204ada'; ctx.fillRect(120, 0, 120, 360); }
                return c.toDataURL('image/png').split(',')[1];
            });
        });
        const photo = (i) => input('photo-' + i + '.png', Buffer.from(imgs[i], 'base64'), 'image/png');
        await page.locator('#scan-capture').waitFor();
        assert.equal(await page.locator('#scan-camera-input').getAttribute('capture'), 'environment');
        const choose = page.waitForEvent('filechooser');
        await page.locator('#scan-capture').click();
        await (await choose).setFiles(photo(0));
        await page.locator('#scan-staging').waitFor();
        await page.locator('#file-input').setInputFiles(input('unreadable.png', Buffer.from('bad image'), 'image/png'));
        await page.locator('#workspace-error').waitFor();
        assert.equal(await page.locator('#scan-active option').count(), 1);
        const [again] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#scan-more-files').click()]);
        await again.setFiles(photo(1));
        await page.waitForFunction(() => document.querySelector('#scan-active').options.length === 2);
        await page.locator('#scan-earlier').click();
        await page.locator('#scan-next').click(); // The two-colour page is now second.
        const grip = page.locator('.crop-grip.right.bottom');
        await grip.scrollIntoViewIfNeeded();
        const corner = await grip.boundingBox();
        const x = corner.x + corner.width/2, y = corner.y + corner.height/2;
        await page.mouse.move(x,y);
        await page.mouse.down();
        await page.mouse.move(x-35,y-40,{steps:5});
        await page.mouse.up();
        await page.locator('#scan-crop-controls summary').click();
        assert.ok(Number(await page.locator('[data-edge="right"]').inputValue()) < 95);
        await page.locator('#scan-uncrop').click();
        await page.locator('[data-edge="right"]').fill('50');
        await page.locator('#scan-rotate').click();
        await page.locator('#scan-filter').selectOption('gray');
        await page.locator('#scan-size').selectOption('fit');
        await page.locator('[data-language="zh-Hant"]').click();
        assert.equal(await page.locator('#scan-save').innerText(), '儲存掃描 PDF');
        await page.setViewportSize({width:320,height:700});
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (!phone) await page.setViewportSize({width:1280,height:900});
        await page.screenshot({path:path.join(output, 'scan-editor-' + (phone?'mobile':'desktop') + '.png'), fullPage: true});
        await page.locator('#scan-save').click();
        const scans = await render(await download('scan.pdf'));
        assert.deepEqual(scans.map(p=>[p.width,p.height]), [[180,270],[270,90]]);
        assert.ok(scans[0].center[1] > scans[0].center[0]+90);
        const [r,g,b] = scans[1].center;
        assert.ok(Math.max(r,g,b)-Math.min(r,g,b)<=2 && r>60 && r<95);
        assert.ok(await page.locator('#scan-ocr-action').isVisible());
        if (!phone) {
            await page.locator('#scan-ocr-action').click();
            const ocr = await render(await download('scan-ocr.pdf'));
            assert.match(ocr[0].text.map(t => t.str).join(' '), /receipt/i);
        }

        await tool('scan-pdf');
        await page.locator('#file-input').setInputFiles(path.join(__dirname, 'fixtures/portrait.heic'));
        await page.locator('#scan-staging').waitFor();
        const portrait = await page.locator('#scan-preview').evaluate(c => c.height > c.width);
        assert.ok(portrait);
        await page.locator('#scan-remove').click();
        await page.locator('#scan-capture').waitFor();

        const source = await sampleDocument();
        await tool('page-numbers');
        await page.locator('#file-input').setInputFiles(input('report.pdf', source));
        await page.locator('#marks-range').fill('9');
        await page.locator('#marks-save').click();
        await page.locator('#workspace-error').waitFor();
        assert.match(await page.locator('#workspace-error').innerText(), /1 至 4/);
        await page.locator('#marks-range').fill('2–4, 2');
        await page.locator('#number-start').fill('8');
        await page.locator('#number-format').selectOption('total');
        await page.locator('#marks-position').selectOption('bottom-right');
        await page.locator('#marks-show-preview').click();
        await page.locator('#marks-preview').waitFor();
        assert.match(await page.locator('#marks-preview-label').innerText(), /第 2 頁/);
        await page.locator('[data-language="en"]').click();
        assert.match(await page.locator('#marks-preview-label').innerText(), /Page 2 of 4/);
        await page.locator('#marks-save').click();
        const numbers = await render(await download('report-numbered.pdf'));
        assert.equal(numbers.length, 4);
        for (const [i,p] of numbers.entries()) {
            assert.ok(p.text.some(t=>t.str === 'Original ' + (i+1)));
            if (!i) { assert.equal(p.text.length,1); continue; }
            const label = p.text.find(t=>t.str===(7+i)+' / 10');
            assert.ok(label, JSON.stringify(p));
            assert.ok(Math.abs(label.xy[0]+label.width - (p.width-24))<1);
            assert.ok(Math.abs(label.xy[1] - (p.height-24))<1);
        }
        await tool('watermark');
        await page.locator('#file-input').setInputFiles(input('report.pdf', source));
        await page.locator('#marks-range').fill('2');
        await page.locator('#watermark-text').fill('機密草稿');
        await page.locator('#watermark-color').fill('#ef142b');
        await page.locator('#marks-show-preview').click();
        await page.locator('#marks-preview').waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.screenshot({path:path.join(output, 'mark-editor-' + (phone?'mobile':'desktop') + '.png'), fullPage: true});
        await page.locator('#marks-save').click();
        const marked = await render(await download('report-watermarked.pdf'));
        assert.ok(marked[1].red > 80 && marked[1].left > 0 && marked[1].bottom < marked[1].height);
        assert.ok(marked.every((p,i) => p.text.some(t=>t.str==='Original '+(i+1)) && (i===1 || p.red===0)));
        await tool('watermark');
        await page.locator('#file-input').setInputFiles(input('logo-test.pdf',source));
        await page.locator('#watermark-kind').selectOption('image');
        await page.locator('#marks-save').click();
        await page.locator('#workspace-error').waitFor();
        assert.match(await page.locator('#workspace-error').innerText(), /PNG or JPEG/);
        await page.locator('#watermark-logo').setInputFiles(photo(0));
        await page.locator('#marks-position').selectOption('top-left');
        await page.locator('#watermark-opacity').fill('100');
        await page.locator('#watermark-angle').fill('0');
        await page.locator('#watermark-width').fill('20');
        await page.locator('#marks-save').click();
        const logos = await render(await download('logo-test-watermarked.pdf'));
        assert.ok(logos.every(p => p.red > 10 && p.top < 12 && p.left < 12 && p.right < p.width/3));
        assert.deepEqual(errors, []);
        console.log('PASS scan capture, crop, rotation, reorder, grayscale, page numbers and text/logo watermarks on rotated crop boxes · ' + (phone?'mobile WebKit':'Chrome'));
    } finally { await browser.close(); }
}
withSite(test).catch(e=>{ console.error(e); process.exitCode=1; });
