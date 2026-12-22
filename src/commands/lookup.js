const {
    ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder,
    InteractionContextType, MessageFlags, SlashCommandBuilder,
} = require('discord.js');
const db = require('../database/db');
const logger = require('../utils/logger');

const ITEMS_PER_PAGE = 10;
const PAGING_TIMEOUT = 5 * 60 * 1000;

function buildPage(title, rows, page) {
    const totalPages = Math.ceil(rows.length / ITEMS_PER_PAGE);
    const start = page * ITEMS_PER_PAGE;

    const description = rows.slice(start, start + ITEMS_PER_PAGE).map((row) => {
        const claimDate = Math.floor(new Date(row.date).getTime() / 1000);
        return `• **Code:** \`${row.code}\`\n  **ID:** \`${row.playerid}\` • <t:${claimDate}:f> (<t:${claimDate}:R>)`;
    }).join('\n');

    const embed = new EmbedBuilder()
        .setTitle(`${title} (Page ${page + 1}/${totalPages})`)
        .setColor(0x0099FF)
        .setTimestamp()
        .setDescription(description);

    const pagingButton = (id, label, disabled) => new ButtonBuilder()
        .setCustomId(id).setLabel(label).setStyle(ButtonStyle.Primary).setDisabled(disabled);
    const buttons = new ActionRowBuilder().addComponents(
        pagingButton('prev', 'Previous', page === 0),
        pagingButton('next', 'Next', page === totalPages - 1),
    );

    return { embeds: [embed], components: totalPages > 1 ? [buttons] : [] };
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('lookup')
        .setDescription('Looks up a playerid')
        .addSubcommand(subcommand =>
            subcommand
                .setName('user')
                .setDescription('Info about a discord user')
                .addUserOption(option =>
                    option.setName('target')
                        .setDescription('user')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('id')
                .setDescription('Info about a player id')
                .addStringOption(option =>
                    option.setName('target')
                        .setDescription('id')
                        .setRequired(true)))
        .setContexts(InteractionContextType.Guild),
    async execute(interaction) {
        let rows;
        let title;

        if (interaction.options.getSubcommand() === 'user') {
            // getUser also works for people who already left the server
            const user = interaction.options.getUser('target');
            title = `Lookup: ${user.username} (${user.id})`;
            rows = db.getPlayerHistory(user.id);
        } else {
            const playerId = interaction.options.getString('target').trim();
            if (!/^\d+$/.test(playerId)) {
                return await interaction.reply({ content: interaction.__('invalid_id', playerId), flags: MessageFlags.Ephemeral });
            }
            title = `Lookup: PlayerID ${playerId}`;
            rows = db.getPlayerHistoryById(playerId);
        }

        if (rows.length === 0) {
            return await interaction.reply({ content: "No records found." });
        }

        let page = 0;
        const response = await interaction.reply(buildPage(title, rows, page));
        if (rows.length <= ITEMS_PER_PAGE) return;

        const collector = response.createMessageComponentCollector({ time: PAGING_TIMEOUT });

        collector.on('collect', async (i) => {
            try {
                if (i.user.id !== interaction.user.id) {
                    return await i.reply({ content: 'These buttons are not for you!', flags: MessageFlags.Ephemeral });
                }
                page += i.customId === 'next' ? 1 : -1;
                page = Math.min(Math.max(page, 0), Math.ceil(rows.length / ITEMS_PER_PAGE) - 1);
                await i.update(buildPage(title, rows, page));
            } catch (error) {
                logger.error(error);
            }
        });

        // Remove the buttons once they stop working
        collector.on('end', () => {
            interaction.editReply({ components: [] }).catch(() => {});
        });
    },
};
