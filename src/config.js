require('dotenv').config();

const developerIds = (process.env.DEVELOPER_IDS || '').split(',').map(id => id.trim()).filter(id => id.length > 0);

const isDeveloper = (uid) => {
    return developerIds.includes(uid);
};

module.exports = {
    isDeveloper,
    // 專案維護者：/about 的署名，以及未預期錯誤的私訊對象
    maintainerId: '523114942434639873',
    logChannel: process.env.LOG_CHANNEL_ID,
    clientId: process.env.CLIENT_ID,
    token: process.env.TOKEN,
    host: process.env.API_HOST,
    game: process.env.GAME_STATUS,
    dbMaxSizeMb: Number(process.env.DB_MAX_SIZE_MB) || 100,
};
