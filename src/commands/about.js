const { SlashCommandBuilder } = require('discord.js');
const config = require('../config');

module.exports = {
    public: true,
    data: new SlashCommandBuilder()
        .setName('about')
        .setDescription('Shows bot information'),
    async execute(interaction, client) {
        const apiPing = Date.now() - interaction.createdTimestamp;
        const wsPing = Math.round(client.ws.ping);

        const content = `Original Developed by Reformed(mayvary), Maintaining by <@${config.maintainerId}> (sangege)
GitHub: <https://github.com/apple050620312/Habby-Monthly-Gift-Bot>
API Ping: ${apiPing}ms | WS Ping: ${wsPing}ms`;

        await interaction.reply({ content, allowedMentions: { parse: [] } });
    }
};
