const {chromium} = require('playwright');

function launchChromium() {
    const server = process.env.FILEBENCH_TEST_PROXY;
    return chromium.launch({
        executablePath: process.env.CHROME_PATH,
        args: server ? ['--proxy-server=' + server, '--proxy-bypass-list=127.0.0.1', '--disable-background-networking', '--disable-quic'] : []
    });
}

function observePrivacy(page) {
    if (!process.env.FILEBENCH_TEST_PROXY) return;
    const origin = new URL(process.env.TEST_URL).origin;
    page.context().on('request', request => {
        const url = new URL(request.url());
        if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin)
            throw new Error('External app request observed: ' + url.origin);
    });
    page.on('websocket', () => { throw new Error('Unexpected app WebSocket'); });
}
module.exports = {launchChromium, observePrivacy};
