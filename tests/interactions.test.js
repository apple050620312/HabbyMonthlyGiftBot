const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { PermissionsBitField } = require('discord.js');
const db = require('../src/database/db');
const habby = require('../src/services/habbyService');
const { execute } = require('../src/events/interactionCreate');
const { fakeInteraction, fakeClient } = require('./helpers/fakes');

const month = new Date().toISOString().slice(0, 7);
const usedCount = () => db.getDb().prepare('SELECT count(*) AS n FROM codes WHERE used=TRUE').get().n;
let client;
let claimResult;

beforeEach(() => {
    db.init(':memory:');
    client = fakeClient();
    claimResult = { code: 0 };
    mock.method(habby, 'generateCaptcha', async () => 'CAPTCHAID');
    mock.method(habby, 'getCaptchaImage', async () => Buffer.from('png'));
    mock.method(habby, 'claimGiftCodes', async () => {
        await new Promise(resolve => setTimeout(resolve, 10));
        return claimResult;
    });
});
afterEach(() => {
    mock.restoreAll();
    db.close();
});

// 從使用者角度走完：按鈕／指令 → ID 表單 → 驗證碼按鈕，回傳驗證碼表單的 customId
async function reachCaptcha(startId, extra = {}) {
    const button = fakeInteraction({ kind: 'button', customId: startId, ...extra });
    await execute(button, client);
    const idModal = button.calls[0].payload.toJSON().custom_id;
    const form = fakeInteraction({ kind: 'modal', customId: idModal, values: { playerId: '12345' }, ...extra });
    await execute(form, client);
    return form.calls.at(-1).payload.components[0].toJSON().components[0].custom_id;
}
const submit = async (customId, extra = {}) => {
    const interaction = fakeInteraction({ kind: 'modal', customId, values: { captcha: '1234' }, ...extra });
    await execute(interaction, client);
    return interaction;
};

test('a successful monthly claim uses the code and starts the cooldown', async () => {
    db.addCodes(['A', 'B'], 'normal', month);
    const id = await reachCaptcha('getCode');
    assert.match((await submit(id)).texts().at(-1), /Congratulations/);
    assert.equal(usedCount(), 1);
    assert.match((await submit(id)).texts().at(-1), /can't claim the gift again/);
    assert.equal(habby.claimGiftCodes.mock.callCount(), 1);
});

test('submitting twice at the same time claims only one code', async () => {
    db.addCodes(['A', 'B'], 'normal', month);
    const id = await reachCaptcha('getCode');
    await Promise.all([submit(id), submit(id)]);
    assert.equal(habby.claimGiftCodes.mock.callCount(), 1);
    assert.equal(usedCount(), 1);
});

test('two players claiming at the same time get different codes', async () => {
    db.addCodes(['A', 'B'], 'normal', month);
    const id = await reachCaptcha('getCode');
    await Promise.all([
        submit(id),
        submit(id.replace('12345', '67890'), { user: { id: '100000000000000002', username: 'other' } }),
    ]);
    const codes = habby.claimGiftCodes.mock.calls.map(c => c.arguments[1]).sort();
    assert.deepEqual(codes, ['A', 'B']);
});

test('a failed request leaves the code available for a retry', async () => {
    db.addCodes(['A'], 'normal', month);
    const id = await reachCaptcha('getCode');
    claimResult = null;
    await submit(id);
    claimResult = { code: 0 };
    assert.match((await submit(id)).texts().at(-1), /Congratulations/);
});

test('custom codes containing a hyphen are redeemed unchanged', async () => {
    const id = await reachCaptcha('manualRedeem-HAPPY-NEW-YEAR');
    await submit(id);
    assert.equal(habby.claimGiftCodes.mock.calls[0].arguments[1], 'HAPPY-NEW-YEAR');
    assert.equal(db.getPlayerHistory('100000000000000001').length, 0);
});

test('log messages can never ping anyone', async () => {
    claimResult = { code: 20401 };
    const id = await reachCaptcha('manualRedeem-`@everyone');
    await submit(id);
    assert.equal(client.logs.length, 1);
    assert.deepEqual(client.logs[0].allowedMentions, { parse: [] });
});

test('an invalid player ID is reported in the user language', async () => {
    const form = fakeInteraction({ kind: 'button', customId: 'getCode', locale: 'zh-TW' });
    await execute(form, client);
    const modal = fakeInteraction({
        kind: 'modal', locale: 'zh-TW', values: { playerId: 'abcd' },
        customId: form.calls[0].payload.toJSON().custom_id,
    });
    await execute(modal, client);
    assert.equal(modal.texts().at(-1), '無效的玩家 ID `abcd`。請再次檢查。');
});

test('members without permission cannot run admin commands', async () => {
    const run = mock.fn(async () => {});
    client.commands.set('codes', { execute: run });
    const interaction = fakeInteraction({ kind: 'command', commandName: 'codes' });
    await execute(interaction, client);
    assert.equal(run.mock.callCount(), 0);
    assert.match(interaction.texts()[0], /only admins/);
});

test('admin commands are refused in a large public channel', async () => {
    const run = mock.fn(async () => {});
    client.commands.set('codes', { execute: run });
    const admin = new PermissionsBitField(PermissionsBitField.Flags.Administrator);
    const interaction = fakeInteraction({
        kind: 'command', commandName: 'codes', memberPermissions: admin, member: { permissions: admin },
        channel: { isDMBased: () => false, permissionsFor: () => new PermissionsBitField(PermissionsBitField.Flags.ViewChannel) },
        guild: { memberCount: 500, roles: { everyone: {} } },
    });
    await execute(interaction, client);
    assert.equal(run.mock.callCount(), 0);
});

test('a command failing after it replied still tells the user', async () => {
    client.commands.set('help', {
        public: true,
        execute: async (i) => { await i.reply({ content: 'working' }); throw new Error('boom'); },
    });
    const interaction = fakeInteraction({ kind: 'command', commandName: 'help' });
    interaction.reply = async () => {
        if (interaction.replied) throw new Error('already replied');
        interaction.replied = true;
    };
    await execute(interaction, client);
    assert.match(interaction.texts().at(-1) || '', /error/i);
});

const customForm = (codes, send, messageId = 'NONE') => fakeInteraction({
    kind: 'modal', customId: `btnModal-custom-55-${messageId}`, values: { message: 'hi', codes },
    guild: { channels: { cache: new Map([['55', { send }]]) } },
});

test('duplicate custom codes produce a single button', async () => {
    const send = mock.fn(async () => {});
    await execute(customForm('A, B, A', send), client);
    const labels = send.mock.calls[0].arguments[0].components.flatMap(r => r.toJSON().components.map(c => c.label));
    assert.deepEqual(labels, ['A', 'B']);
});

test('failing to post buttons is reported instead of crashing', async () => {
    const form = customForm('A', async () => { throw new Error('Missing Permissions'); });
    await execute(form, client);
    assert.match(form.texts().at(-1), /error/i);
});

const config = require('../src/config');
const admin = new PermissionsBitField(PermissionsBitField.Flags.Administrator);
async function runAdminCommand(overrides) {
    const run = mock.fn(async () => {});
    client.commands.set('codes', { execute: run });
    await execute(fakeInteraction({ kind: 'command', commandName: 'codes', memberPermissions: admin, guildId: '1', ...overrides }), client);
    return run.mock.callCount();
}

test('admin commands are refused when channel visibility cannot be determined', async () => {
    assert.equal(await runAdminCommand({}), 1);
    assert.equal(await runAdminCommand({ channel: null }), 0);
    assert.equal(await runAdminCommand({ guild: null }), 0);
});

test('ADMIN_GUILD_IDS limits server admins to the listed servers', async (t) => {
    t.after(() => { config.adminGuildIds = []; });
    config.adminGuildIds = ['1'];
    assert.equal(await runAdminCommand({ guildId: '1' }), 1);
    assert.equal(await runAdminCommand({ guildId: '2' }), 0);
});

test('ADMIN_GUILD_IDS ignores boosts of other servers', async (t) => {
    t.after(() => { config.adminGuildIds = []; });
    config.adminGuildIds = ['1'];
    const { isBooster } = require('../src/flows/claimFlow');
    const member = { premiumSinceTimestamp: 1 };
    assert.equal(isBooster({ guildId: '1', member }), true);
    assert.equal(isBooster({ guildId: '2', member }), false);
});

test('player IDs with leading zeros are rejected', async () => {
    const modal = fakeInteraction({ kind: 'modal', customId: 'idModal|', values: { playerId: '012345' } });
    await execute(modal, client);
    assert.match(modal.texts().at(-1), /Invalid Player ID/);
});
