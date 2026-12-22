const { InteractionContextType, MessageFlags, SlashCommandBuilder } = require('discord.js');
const axios = require('axios');
const db = require('../database/db');

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_UPLOAD_BYTES = 10 * 1000 * 1000;

const replyPrivately = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

async function upload(interaction) {
    const attachment = interaction.options.getAttachment('file');
    const type = interaction.options.getString('type');
    const month = interaction.options.getString('month');

    if (!/\.(txt|csv)$/i.test(attachment.name)) {
        return await replyPrivately(interaction, "Please upload a valid .txt or .csv file.");
    }
    if (attachment.size > MAX_UPLOAD_BYTES) {
        return await replyPrivately(interaction, "The file is too large (max 10MB).");
    }
    if (!MONTH_PATTERN.test(month)) {
        return await replyPrivately(interaction, "Invalid month format. Please use YYYY-MM (e.g., 2024-05).");
    }
    if (month < db.getCurrentMonth()) {
        return await replyPrivately(interaction, `The month ${month} has already passed (UTC), so these codes could never be claimed.`);
    }

    await interaction.deferReply();

    try {
        const { data } = await axios.get(attachment.url, { responseType: 'text', timeout: 60 * 1000 });
        const codes = data.split(/[\r\n,]+/).map(c => c.trim()).filter(Boolean);
        if (codes.length === 0) {
            return await interaction.editReply({ content: "The uploaded file is empty or contains no valid codes." });
        }

        const added = db.addCodes(codes, type, month);
        const skipped = codes.length - added;
        const note = skipped > 0 ? ` Skipped ${skipped} duplicate codes.` : '';
        await interaction.editReply({ content: `✅ Successfully uploaded **${added}** ${type} codes assigned to the **${month}** batch.${note}` });
    } catch (error) {
        await interaction.editReply({ content: `Failed to process the uploaded file: ${error.message}` });
    }
}

async function remove(interaction) {
    const type = interaction.options.getString('type');
    const month = interaction.options.getString('month');

    if (month !== 'active' && !MONTH_PATTERN.test(month)) {
        return await replyPrivately(interaction, "Invalid month format. Please use YYYY-MM (e.g., 2024-05) or 'active'.");
    }

    const deletedCount = db.removeMonthCodes(type, month);
    await interaction.reply({ content: `Successfully removed **${deletedCount}** unused ${type} codes from the '${month}' batch.` });
}

async function get(interaction) {
    const code = db.reserveCode('codes');
    if (!code) return await interaction.reply({ content: interaction.__('no_more_gifts') });

    db.markCodeUsed('codes', code);
    db.releaseCode(code);
    await interaction.reply({ content: interaction.__('your_code_is', code) });
}

const subcommands = { upload, remove, get };

module.exports = {
    data: new SlashCommandBuilder()
        .setName('codes')
        .setDescription('Manage gift codes in the database')
        .addSubcommand(subcommand =>
            subcommand
                .setName('upload')
                .setDescription('Upload a list of gift codes')
                .addAttachmentOption(option =>
                    option.setName('file')
                        .setDescription('The .txt or .csv file containing the codes')
                        .setRequired(true))
                .addStringOption(option =>
                    option.setName('type')
                        .setDescription('The type of codes')
                        .setRequired(true)
                        .addChoices(
                            { name: 'Normal', value: 'normal' },
                            { name: 'Nitro', value: 'nitro' }
                        ))
                .addStringOption(option =>
                    option.setName('month')
                        .setDescription('The active month for these codes (YYYY-MM)')
                        .setRequired(true))
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('remove')
                .setDescription('Remove unused gift codes in bulk')
                .addStringOption(option =>
                    option.setName('type')
                        .setDescription('The type of codes to remove')
                        .setRequired(true)
                        .addChoices(
                            { name: 'Normal', value: 'normal' },
                            { name: 'Nitro', value: 'nitro' }
                        ))
                .addStringOption(option =>
                    option.setName('month')
                        .setDescription('The month to remove (YYYY-MM), or "active" for old codes without a month')
                        .setRequired(true))
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('get')
                .setDescription('Get a single unused normal code directly')
        )
        .setContexts(InteractionContextType.Guild),

    async execute(interaction) {
        await subcommands[interaction.options.getSubcommand()](interaction);
    },
};
