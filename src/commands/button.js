const { InteractionContextType, MessageFlags, PermissionsBitField, SlashCommandBuilder } = require('discord.js');
const { presentMonthlyForm, presentCustomForm } = require('../flows/buttonForms');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('button')
        .setDescription('Post claim buttons to channels')
        .addSubcommand(subcommand =>
            subcommand
                .setName('monthly')
                .setDescription('Post a button for users to claim a random code from the database')
                .addChannelOption(option =>
                    option.setName('channel')
                        .setDescription('Channel to post to')
                        .setRequired(true))
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('custom')
                .setDescription('Post buttons for specific custom gift codes')
                .addChannelOption(option =>
                    option.setName('channel')
                        .setDescription('Channel to post to')
                        .setRequired(true))
                .addStringOption(option =>
                    option.setName('message_id')
                        .setDescription('Optional: Message ID to edit instead of sending new')
                        .setRequired(false))
        )
        .setContexts(InteractionContextType.Guild),

    async execute(interaction) {
        const channel = interaction.options.getChannel('channel');

        // Check permissions in target channel
        if (!interaction.guild.members.me.permissionsIn(channel).has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages], true)) {
            return await interaction.reply({ content: interaction.__('permission_error'), flags: MessageFlags.Ephemeral });
        }

        if (interaction.options.getSubcommand() === 'monthly') {
            return await presentMonthlyForm(interaction, channel.id);
        }

        // Discord's "Copy ID" can yield "channelId-messageId"; only the last part is the message
        const messageId = interaction.options.getString('message_id')?.trim().split('-').pop();
        if (messageId && !/^\d{17,20}$/.test(messageId)) {
            return await interaction.reply({ content: 'Invalid message ID.', flags: MessageFlags.Ephemeral });
        }
        await presentCustomForm(interaction, channel.id, messageId);
    },
};
