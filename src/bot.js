const { Client, Collection, GatewayIntentBits } = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const db = require('./database/db');
const logger = require('./utils/logger');
const { loadCommandModules } = require('./utils/commandLoader');
const { deployCommands } = require('../deploy');

const MAINTENANCE_INTERVAL = 6 * 60 * 60 * 1000;

// 機器人只處理 interaction，不讀取訊息，因此只需要 Guilds
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.commands = new Collection();

function loadEvents() {
    const eventsPath = path.join(__dirname, 'events');
    for (const file of fs.readdirSync(eventsPath).filter(name => name.endsWith('.js'))) {
        const event = require(path.join(eventsPath, file));
        client[event.once ? 'once' : 'on'](event.name, (...args) => event.execute(...args, client));
    }
}

function runMaintenance() {
    try {
        const expired = db.purgeExpiredCodes();
        if (expired > 0) logger.info(`Removed ${expired} expired codes.`);
        db.purgeOldData(config.dbMaxSizeMb);
    } catch (error) {
        logger.error(`Database maintenance failed: ${error.message}`);
    }
}

async function handleUncaughtException(err) {
    logger.error(err);

    // Expired interactions and network hiccups are not worth a DM
    if (err?.name === 'DiscordAPIError[10062]' || err?.name === 'ConnectTimeoutError') return;
    if (!client.isReady()) return;

    try {
        const maintainer = await client.users.fetch(config.maintainerId);
        await maintainer.send(`\`\`\`${String(err?.stack || err).slice(0, 1900)}\`\`\``);
    } catch (error) {
        logger.error(`Failed to DM maintainer: ${error.message}`);
    }
}

let shuttingDown = false;
async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("Shutting down...");

    // Stop receiving new events before closing the database
    await client.destroy();
    db.close();

    logger.info("Goodbye.");
    process.exit(0);
}

async function start() {
    const missing = Object.entries({ TOKEN: config.token, CLIENT_ID: config.clientId, API_HOST: config.host })
        .filter(([, value]) => !value)
        .map(([name]) => name);
    if (missing.length > 0) {
        logger.error(`Missing required settings in .env: ${missing.join(', ')}`);
        process.exitCode = 1;
        return;
    }

    process.on('uncaughtException', handleUncaughtException);
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

    db.init();
    runMaintenance();
    db.logStats();
    setInterval(runMaintenance, MAINTENANCE_INTERVAL);

    // Auto-deploy commands on startup
    await deployCommands();

    for (const command of loadCommandModules()) client.commands.set(command.data.name, command);
    loadEvents();

    try {
        await client.login(config.token);
    } catch (error) {
        logger.error(`Login failed: ${error.message}`);
        db.close();
        process.exit(1);
    }

    // Handle Console Input for 'stop' command
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (data) => {
        if (['stop', 'exit'].includes(data.trim())) shutdown();
    });
}

module.exports = { start };
