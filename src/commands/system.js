const { AttachmentBuilder, InteractionContextType, SlashCommandBuilder } = require('discord.js');
const db = require('../database/db');
const logger = require('../utils/logger');

function formatStats(rows, label) {
    if (rows.length === 0) return `### ${label}:\n- Total : 0 codes`;

    const formatLine = (name, { left, count, percent }) => `- ${name}: ${percent}% (${left} / ${count})`;
    const currentMonth = db.getCurrentMonth();
    return [
        `### ${label}:`,
        formatLine('Total ', db.sumStats(rows)),
        ...rows.map(row => formatLine(
            `${row.active_month === currentMonth ? 'Active' : 'Future'} (${row.active_month})`,
            db.sumStats([row]),
        )),
    ].join('\n');
}

async function status(interaction, client) {
    const before = Date.now();
    const response = await interaction.reply({ content: interaction.__('checking'), withResponse: true });
    const apiPing = response.resource.message.createdTimestamp - interaction.createdTimestamp;

    const dbStart = Date.now();
    const stats = db.getStats();
    const dbPing = Date.now() - dbStart;

    await interaction.editReply([
        formatStats(stats.codes, 'Normal codes remaining'),
        formatStats(stats.nitro, 'Nitro codes remaining'),
        '',
        `Real time total ${Date.now() - before}ms | API ${apiPing}ms | WS ${Math.round(client.ws.ping)}ms | DB ${dbPing}ms | DB Size ${db.getSizeMb()}MB`,
    ].join('\n'));
}

async function backup(interaction) {
    await interaction.deferReply();
    try {
        await interaction.editReply({
            content: "Here you go :)",
            files: [new AttachmentBuilder(db.createBackup(), { name: 'database.sqlite' })],
        });
    } catch (error) {
        logger.error(error);
        await interaction.editReply({ content: `Failed to upload the backup (${db.getSizeMb()}MB): ${error.message}` });
    }
}

const subcommands = { status, backup };

module.exports = {
    data: new SlashCommandBuilder()
        .setName('system')
        .setDescription('System maintenance and status')
        .addSubcommand(subcommand =>
            subcommand
                .setName('status')
                .setDescription('Checks bot and database status')
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('backup')
                .setDescription('Backup a copy of the database')
        )
        .setContexts(InteractionContextType.Guild),

    async execute(interaction, client) {
        await subcommands[interaction.options.getSubcommand()](interaction, client);
    },
};
