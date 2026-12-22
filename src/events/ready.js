const config = require('../config');
const logger = require('../utils/logger');
const { ActivityType, PermissionsBitField } = require('discord.js');

module.exports = {
    name: 'clientReady',
    once: true,
    execute(client) {
        logger.info(`Bot has started as ${client.user.tag}`);
        if (config.game) client.user.setActivity(config.game, { type: ActivityType.Playing });

        if (config.adminGuildIds.length === 0) {
            logger.warn("ADMIN_GUILD_IDS is not set: administrators of every server this bot is in can use admin commands, including /system backup.");
        }

        const channel = client.channels.cache.get(config.logChannel);
        if (!channel) {
            logger.warn(`Log channel ${config.logChannel} not found!`);
        } else if (!channel.guild.members.me.permissionsIn(channel).has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages], true)) {
            logger.error("Missing permissions to post in log channel");
        }

        for (const guild of client.guilds.cache.values()) {
            logger.info(`Guild: ${guild.name} (${guild.id}) - Members: ${guild.memberCount}`);
        }
    },
};
