const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs/promises');
const { pipeline } = require('node:stream/promises');
const root = path.resolve(__dirname, '../public');
const rules = require('../vercel.json').headers.map(({source, headers}) => ({path: new RegExp('^' + source + '$'), headers}));
const types = {
    '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript',
    '.css':'text/css', '.json':'application/json', '.png':'image/png', '.webp':'image/webp',
    '.pdf':'application/pdf', '.wasm':'application/wasm', '.ttf':'font/ttf'
};

function createLocalServer() {
    return http.createServer(async (req, res) => {
        // Only the browser origin printed at startup may address this listener.
        const port = req.socket.localPort;
        if (req.headers.host !== '127.0.0.1:' + port) return res.writeHead(403).end();
        if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, {Allow:'GET, HEAD'}).end();
        if (req.headers['transfer-encoding'] || Number(req.headers['content-length']) > 0) return res.writeHead(400).end();
        if (!req.url.startsWith('/') || req.url.startsWith('//')) return res.writeHead(400).end();
        if (req.headers['sec-fetch-site'] === 'cross-site') return res.writeHead(403).end();
        let pathname;
        try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
        catch { return res.writeHead(400).end(); }
        const requested = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
        let handle;
        try {
            const file = await fs.realpath(requested);
            if (!file.startsWith(root + path.sep)) return res.writeHead(404).end();
            handle = await fs.open(file);
            const info = await handle.stat();
            if (!info.isFile()) return res.writeHead(404).end();
            res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
            for (const rule of rules) if (rule.path.test(pathname)) {
                for (const {key, value} of rule.headers) res.setHeader(key, value);
            }
            res.setHeader('Content-Length', info.size);
            if (req.method === 'HEAD') return res.end();
            await pipeline(handle.createReadStream(), res);
        } catch {
            if (!res.headersSent && !res.destroyed) res.writeHead(404).end();
            else res.destroy();
        } finally { if (handle) await handle.close(); }
    });
}

if (require.main === module) {
    (async () => {
        await fs.access(path.join(root, 'index.html'));
        const port = Number(process.env.PORT || 4173);
        const server = createLocalServer();
        server.once('error', error => { console.error('Local server:', error.code || 'startup failed'); process.exitCode = 1; });
        server.listen(port, '127.0.0.1', () => console.log('FileBench is ready at http://127.0.0.1:' + server.address().port));
    })().catch(() => { console.error('Build FileBench with npm run build before starting the local server.'); process.exitCode = 1; });
}
module.exports = {createLocalServer};
