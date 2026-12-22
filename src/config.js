require('dotenv').config();

const parseIds = (value) => (value || '').split(',').map(id => id.trim()).filter(id => id.length > 0);

const developerIds = parseIds(process.env.DEVELOPER_IDS);

const isDeveloper = (uid) => {
    return developerIds.includes(uid);
};

module.exports = {
    isDeveloper,
    // 信任的伺服器；留空代表信任所有機器人所在的伺服器
    adminGuildIds: parseIds(process.env.ADMIN_GUILD_IDS),
    isTrustedGuild(guildId) {
        return this.adminGuildIds.length === 0 || this.adminGuildIds.includes(guildId);
    },
    // 專案維護者：/about 的署名，以及未預期錯誤的私訊對象
    maintainerId: '523114942434639873',
    logChannel: process.env.LOG_CHANNEL_ID,
    clientId: process.env.CLIENT_ID,
    token: process.env.TOKEN,
    host: process.env.API_HOST,
    game: process.env.GAME_STATUS,
    dbMaxSizeMb: Number(process.env.DB_MAX_SIZE_MB) || 100,
};
