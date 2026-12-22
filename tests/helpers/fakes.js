const { PermissionsBitField } = require('discord.js');

// 最小的 interaction 替身：只模擬 Discord 端，流程與資料庫都跑真的
function fakeInteraction(overrides = {}) {
    const calls = [];
    const record = (method) => async (payload) => {
        calls.push({ method, payload });
        if (method === 'reply' || method === 'update') interaction.replied = true;
        return {};
    };
    const kind = overrides.kind;
    const interaction = {
        calls,
        locale: 'en-US',
        customId: '',
        replied: false,
        deferred: false,
        user: { id: '100000000000000001', username: 'tester' },
        member: { premiumSinceTimestamp: null, permissions: new PermissionsBitField(0n) },
        memberPermissions: new PermissionsBitField(0n),
        channel: { isDMBased: () => false, permissionsFor: () => new PermissionsBitField(0n) },
        guild: { memberCount: 5, roles: { everyone: {} }, channels: { cache: new Map() } },
        inGuild: () => true,
        isChatInputCommand: () => kind === 'command',
        isButton: () => kind === 'button',
        isModalSubmit: () => kind === 'modal',
        reply: record('reply'),
        update: record('update'),
        editReply: record('editReply'),
        showModal: record('showModal'),
        texts: () => calls.map(c => c.payload.content),
        ...overrides,
    };
    interaction.fields = { getTextInputValue: (name) => (overrides.values || {})[name] };
    return interaction;
}

function fakeClient() {
    const logs = [];
    return {
        logs,
        commands: new Map(),
        channels: { cache: { get: () => ({ send: async (payload) => { logs.push(payload); } }) } },
    };
}

module.exports = { fakeInteraction, fakeClient };
