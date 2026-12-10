const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const root = path.resolve(__dirname, '../public');
const headers = require('../vercel.json').headers;
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.pdf':'application/pdf', '.webp':'image/webp', '.gz':'application/octet-stream' };

async function withSite(test) {
    if (process.env.TEST_URL) return test(process.env.TEST_URL);
    const server = http.createServer((req, res) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
            res.writeHead(404).end(); return;
        }
        res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
        for (const { source, headers: values } of headers) {
            if (new RegExp('^' + source + '$').test(pathname)) {
                for (const { key, value } of values) res.setHeader(key, value);
            }
        }
        fs.createReadStream(file).pipe(res);
    });
    await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, '127.0.0.1', resolve); });
    try { return await test('http://127.0.0.1:' + server.address().port); }
    finally { server.close(); }
}
module.exports = { withSite };
