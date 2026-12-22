const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const ready = require('../src/events/ready');

function warningsFor(adminGuildIds) {
    const original = config.adminGuildIds;
    config.adminGuildIds = adminGuildIds;
    const warn = mock.method(console, 'warn', () => {});
    try {
        ready.execute({
            user: { tag: 'bot', setActivity: () => {} },
            channels: { cache: new Map() },
            guilds: { cache: new Map() },
        });
        return warn.mock.calls.map(call => call.arguments[0]).join('\n');
    } finally {
        warn.mock.restore();
        config.adminGuildIds = original;
    }
}

test('startup warns when administrators of every server are trusted', () => {
    assert.match(warningsFor([]), /ADMIN_GUILD_IDS/);
    assert.doesNotMatch(warningsFor(['1']), /ADMIN_GUILD_IDS/);
});
