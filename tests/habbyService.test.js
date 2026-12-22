const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const sharp = require('sharp');
const config = require('../src/config');
const habby = require('../src/services/habbyService');

let server;
let lastClaim;

before(async () => {
    const image = await sharp({ create: { width: 4, height: 4, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    server = http.createServer(async (req, res) => {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const json = (status, body) => {
            res.writeHead(status, { 'content-type': 'application/json' });
            res.end(JSON.stringify(body));
        };
        if (req.url === '/sub/api/v1/captcha/generate') return json(200, { code: 0, data: { captchaId: 'abc' } });
        if (req.url === '/sub/api/v1/captcha/image/abc') return res.end(image);
        if (req.url === '/sub/api/v1/giftcode/claim') {
            lastClaim = JSON.parse(Buffer.concat(chunks));
            return lastClaim.giftCode === 'DOWN' ? json(500, { error: 'down' }) : json(200, { code: 20402 });
        }
        json(404, {});
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    config.host = `http://127.0.0.1:${server.address().port}/sub/`;
});
after(() => { server.closeAllConnections(); server.close(); });

test('fetches a captcha and flattens it onto a white background', async () => {
    assert.equal(await habby.generateCaptcha(), 'abc');
    const { data, info } = await sharp(await habby.getCaptchaImage('abc')).raw().toBuffer({ resolveWithObject: true });
    assert.equal(info.channels, 3);
    assert.deepEqual([...data.subarray(0, 3)], [255, 255, 255]);
});

test('claimGiftCodes sends the expected payload and returns the API response', async () => {
    assert.deepEqual(await habby.claimGiftCodes('12345', 'CODE', 'abc', '1234'), { code: 20402 });
    assert.deepEqual(lastClaim, { userId: '12345', giftCode: 'CODE', captchaId: 'abc', captcha: '1234' });
});

test('failed requests return null instead of throwing', async () => {
    assert.equal(await habby.claimGiftCodes('12345', 'DOWN', 'abc', '1234'), null);
    assert.equal(await habby.getCaptchaImage('missing'), null);
});
