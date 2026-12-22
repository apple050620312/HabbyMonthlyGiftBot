const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const logger = require('../src/utils/logger');

test('logged errors keep the stack but not attached request details', () => {
    const output = mock.method(console, 'error', () => {});
    logger.error(Object.assign(new Error('boom'), { url: 'https://discord.com/api/interactions/1/SECRET/callback', requestBody: 'BODY' }));
    const text = output.mock.calls[0].arguments[0];
    output.mock.restore();
    assert.match(text, /boom[\s\S]*logger\.test\.js/);
    assert.doesNotMatch(text, /SECRET|BODY/);
});
