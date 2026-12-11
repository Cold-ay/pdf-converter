const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {randomUUID} = require('node:crypto');
const {PDFDocument} = require('pdf-lib');
const {launchChromium, observePrivacy} = require('./browser.cjs');
const assert = require('node:assert/strict');
const {createLocalServer} = require('../scripts/serve.cjs');

async function listen(server) {
    await new Promise((resolve,reject) => { server.once('error', reject); server.listen(0,'127.0.0.1',resolve); });
    return 'http://127.0.0.1:' + server.address().port;
}

async function checkPrivateFields(url, marker, password) {
    const pdf = await PDFDocument.create();
    pdf.addPage().drawText(marker);
    pdf.setTitle(marker);
    pdf.setAuthor(marker);
    const file = {name: marker + '.pdf', mimeType:'application/pdf', buffer:Buffer.from(await pdf.save())};
    const browser = await launchChromium();
    try {
        const page = await browser.newPage();
        await page.addInitScript(() => { window.showSaveFilePicker = undefined; });
        observePrivacy(page);
        await page.goto(url + '/#pdf-to-text');
        await page.locator('#file-input').setInputFiles(file);
        await page.locator('#text-preview').waitFor();
        assert.ok((await page.locator('#text-preview').inputValue()).includes(marker));
        await page.locator('#tab-encrypt-pdf').click();
        await page.locator('#file-input').setInputFiles(file);
        await page.locator('#encrypt-pw').fill(password);
        await page.locator('#encrypt-pw-confirm').fill(password);
        await page.locator('#encrypt-start-btn').click();
        await page.locator('#single-download-btn').waitFor();
        assert.equal(await page.locator('#encrypt-pw').inputValue(), '');
        assert.equal(await page.locator('#encrypt-pw-confirm').inputValue(), '');
        const storage = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie]));
        assert.ok(!storage.includes(marker) && !storage.includes(password));
        await page.locator('#tab-page-numbers').click();
        await page.locator('#file-input').setInputFiles(file);
        await page.locator('#marks-save').click();
        const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#single-download-btn').click()]);
        const output = await PDFDocument.load(fs.readFileSync(await download.path()));
        assert.equal(output.getAuthor(), marker);
        console.log('Verified that a numbered PDF retains the source author metadata.');
    } finally { await browser.close(); }
}

async function main() {
    const local = createLocalServer();
    let reads = 0;
    const unexpected = new Set();
    const blocked = new Set();
    const deny = http.createServer((req,res) => { blocked.add(new URL(req.url,'http://unknown').hostname); res.writeHead(403).end(); });
    deny.on('connect', (req,socket) => { blocked.add(req.url.split(':')[0]); socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); });
    try {
        const url = await listen(local);
        const proxy = await listen(deny);
        process.env.TEST_URL = url;
        process.env.FILEBENCH_TEST_PROXY = proxy;
        const marker = 'FB-' + randomUUID();
        const password = randomUUID().slice(0,20);
        assert.equal((await fetch(url, {method:'POST'})).status, 405);
        local.on('request', req => {
            const target = new URL(req.url, url);
            const file = path.join(__dirname, '../public', decodeURIComponent(target.pathname === '/' ? '/index.html' : target.pathname));
            if (!['GET','HEAD'].includes(req.method) || req.headers['transfer-encoding'] || Number(req.headers['content-length']) > 0 ||
                target.search || !fs.existsSync(file)) unexpected.add('non-static request');
            const metadata = JSON.stringify([req.url, req.headers]);
            if ([marker,password].some(value => metadata.includes(value))) unexpected.add('private test value in request');
            reads++;
        });
        local.on('upgrade', (_req, socket) => { unexpected.add('local WebSocket'); socket.destroy(); });
        for (const suite of ['regression','office','workspace','language','scan-edit']) {
            const child = spawn(process.execPath,[path.join(__dirname,suite+'.cjs')],{
                stdio:'inherit',env:{...process.env,TEST_BROWSER:'chromium',TEST_SECTION:'',TEST_URL:url,FILEBENCH_TEST_PROXY:proxy}
            });
            const status = await new Promise((resolve,reject) => { child.once('error',reject); child.once('exit',resolve); });
            assert.equal(status,0,suite + ' failed with external HTTP(S) blocked');
        }
        await checkPrivateFields(url, marker, password);
        assert.ok(reads > 0);
        assert.deepEqual([...unexpected],[]);
        console.log('PASS privacy: '+reads+' loopback reads of packaged files, zero request bodies or query strings, zero observed external app requests. Private filename, text and password markers absent from request metadata and tested web storage.');
    } finally {
        console.log('Denying proxy: no forwarded traffic. Blocked destinations:', [...blocked].join(', ') || 'none');
        for (const server of [local,deny]) { server.closeAllConnections(); server.close(); }
    }
}
main().catch(error => { console.error(error.message); process.exitCode=1; });
