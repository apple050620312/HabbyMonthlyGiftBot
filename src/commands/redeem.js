const { InteractionContextType, SlashCommandBuilder } = require('discord.js');
const { MAX_CODE_LENGTH, presentIdModal } = require('../flows/claimFlow');

module.exports = {
    public: true,
    data: new SlashCommandBuilder()
        .setName('redeem')
        .setDescription('Redeem a specific gift code')
        .addStringOption(option =>
            option.setName('code')
                .setDescription('The gift code to redeem')
                .setMaxLength(MAX_CODE_LENGTH)
                .setRequired(true))
        .setContexts(InteractionContextType.Guild),
    async execute(interaction) {
        const code = interaction.options.getString('code').trim();
        await presentIdModal(interaction, code);
    },
};
