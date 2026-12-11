const {createLocalServer} = require('../scripts/serve.cjs');

async function withSite(test) {
    if (process.env.TEST_URL) return test(process.env.TEST_URL);
    const server = createLocalServer();
    await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, '127.0.0.1', resolve); });
    try { return await test('http://127.0.0.1:' + server.address().port); }
    finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}
module.exports = {withSite};
