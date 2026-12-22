const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const db = require('../src/database/db');
const { applyLang } = require('../src/utils/i18n');
const { fakeInteraction } = require('./helpers/fakes');

const commands = fs.readdirSync(path.join(__dirname, '../src/commands')).map(f => require(`../src/commands/${f}`));
const month = new Date().toISOString().slice(0, 7);

beforeEach(() => db.init(':memory:'));
afterEach(() => { mock.restoreAll(); db.close(); });

test('only redeem, help and about are open to everyone', () => {
    const open = commands.filter(c => c.public).map(c => c.data.toJSON().name).sort();
    assert.deepEqual(open, ['about', 'help', 'redeem']);
});

test('/lookup user works for users who left the server', async () => {
    db.recordClaim('42', '12345', 'A');
    const interaction = fakeInteraction({
        options: { getSubcommand: () => 'user', getMember: () => null, getUser: () => ({ id: '42', username: 'gone' }) },
    });
    applyLang(interaction);
    await require('../src/commands/lookup').execute(interaction);
    assert.match(interaction.calls[0].payload.embeds[0].toJSON().title, /gone \(42\)/);
});

async function upload(text, uploadMonth) {
    mock.method(require('axios'), 'get', async () => ({ data: text }));
    const interaction = fakeInteraction({
        options: {
            getSubcommand: () => 'upload',
            getAttachment: () => ({ name: 'c.txt', url: 'x', size: text.length }),
            getString: (n) => ({ type: 'normal', month: uploadMonth })[n],
        },
        deferReply: async () => {},
    });
    applyLang(interaction);
    // 管理員權限由 interactionCreate 把關，這裡直接給權限
    interaction.member.permissions.add(8n);
    await require('../src/commands/codes').execute(interaction);
    return interaction.texts().at(-1);
}

test('/codes upload reports skipped duplicates', async () => {
    assert.match(await upload('A\r\nB\nA', month), /\*\*2\*\*.*1 duplicate/s);
});

test('/codes upload rejects impossible and past months', async () => {
    assert.match(await upload('A', '2999-13'), /Invalid month/);
    assert.match(await upload('A', '2000-01'), /already passed/);
});

async function run(name, subcommand, overrides = {}, strings = {}) {
    const interaction = fakeInteraction({
        createdTimestamp: 1000,
        options: { getSubcommand: () => subcommand, getString: (n) => strings[n] ?? null, getChannel: () => ({ id: '55' }) },
        deferReply: async () => {},
        ...overrides,
    });
    applyLang(interaction);
    await require(`../src/commands/${name}`).execute(interaction, { ws: { ping: 12 } });
    return interaction;
}

test('/system status shows the remaining codes per month', async () => {
    db.addCodes(['A', 'B'], 'normal', month);
    db.addCodes(['C'], 'normal', '2999-01');
    db.markCodeUsed('codes', 'A');
    const interaction = await run('system', 'status', {
        reply: async () => ({ resource: { message: { createdTimestamp: 1050 } } }),
    });
    const text = interaction.calls.at(-1).payload;
    assert.match(text, /Total : 67% \(2 \/ 3\)/);
    assert.ok(text.includes(`- Active (${month}): 50% (1 / 2)`));
    assert.ok(text.includes('- Future (2999-01): 100% (1 / 1)'));
    assert.match(text, /API 50ms/);
});

test('/system backup attaches the database', async () => {
    const [file] = (await run('system', 'backup')).calls.at(-1).payload.files;
    assert.equal(file.name, 'database.sqlite');
    assert.equal(file.attachment.subarray(0, 15).toString(), 'SQLite format 3');
});

const guild = { members: { me: { permissionsIn: () => ({ has: () => true }) } } };

test('/button custom accepts a channelId-messageId reference', async () => {
    const interaction = await run('button', 'custom', { guild }, { message_id: '111111111111111111-222222222222222222' });
    assert.equal(interaction.calls[0].payload.toJSON().custom_id, 'btnModal-custom-55-222222222222222222');
});

test('/codes get hands out a code only once', async () => {
    db.addCodes(['A'], 'normal', month);
    assert.match((await run('codes', 'get')).texts()[0], /`A`/);
    assert.match((await run('codes', 'get')).texts()[0], /no more gifts/);
});
