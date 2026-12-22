const { MessageFlags, PermissionsBitField } = require('discord.js');
const config = require('../config');
const claimFlow = require('../flows/claimFlow');
const buttonForms = require('../flows/buttonForms');
const logger = require('../utils/logger');
const { applyLang } = require('../utils/i18n');

// Admin commands are refused in channels everyone can see when the server is larger than this
const MAX_PUBLIC_VIEWERS = 100;

function isExposedChannel(interaction) {
    if (!interaction.inGuild()) return false; // Only developers get this far in DMs
    if (!interaction.guild || !interaction.channel) return true;

    // 無法判斷頻道是否公開時，一律視為公開
    const permissions = interaction.channel.permissionsFor(interaction.guild.roles.everyone);
    const everyoneCanView = !permissions || permissions.has(PermissionsBitField.Flags.ViewChannel);
    return everyoneCanView && interaction.guild.memberCount > MAX_PUBLIC_VIEWERS;
}

async function handleCommand(interaction, client) {
    const isDeveloper = config.isDeveloper(interaction.user.id);
    if (!interaction.inGuild() && !isDeveloper) {
        return await interaction.reply({ content: interaction.__('no_dm') });
    }

    const command = client.commands.get(interaction.commandName);
    if (!command) return;

    // 指令預設僅限管理員，除非明確標示 public
    if (!command.public) {
        const isAdmin = config.isTrustedGuild(interaction.guildId)
            && interaction.memberPermissions?.has(PermissionsBitField.Flags.Administrator);
        if (!isDeveloper && !isAdmin) {
            return await interaction.reply({ content: interaction.__('only_admins'), flags: MessageFlags.Ephemeral });
        }
        if (isExposedChannel(interaction)) {
            return await interaction.reply({
                content: `❌ For security, admin commands cannot be run in a public channel with more than ${MAX_PUBLIC_VIEWERS} viewable members. Please use a private admin channel.`,
                flags: MessageFlags.Ephemeral,
            });
        }
    }

    await command.execute(interaction, client);
}

async function handleButton(interaction) {
    const { customId } = interaction;
    if (customId === buttonForms.MONTHLY_BUTTON_ID) {
        await claimFlow.presentIdModal(interaction);
    } else if (customId.startsWith(buttonForms.CUSTOM_BUTTON_PREFIX)) {
        await claimFlow.presentIdModal(interaction, customId.slice(buttonForms.CUSTOM_BUTTON_PREFIX.length));
    } else if (customId.startsWith(claimFlow.CAPTCHA_PREFIX)) {
        await claimFlow.presentCaptchaModal(interaction);
    }
}

async function handleModal(interaction, client) {
    const { customId } = interaction;
    if (customId.startsWith(buttonForms.FORM_PREFIX)) {
        await buttonForms.handleFormSubmit(interaction);
    } else if (customId.startsWith(claimFlow.ID_MODAL_PREFIX)) {
        await claimFlow.handleIdSubmit(interaction);
    } else if (customId.startsWith(claimFlow.CAPTCHA_PREFIX)) {
        await claimFlow.handleCaptchaSubmit(interaction, client);
    }
}

async function reportError(interaction, error) {
    logger.error(error);
    const content = interaction.__('command_error');
    try {
        if (interaction.replied || interaction.deferred) {
            await interaction.editReply({ content, components: [], files: [] });
        } else {
            await interaction.reply({ content, flags: MessageFlags.Ephemeral });
        }
    } catch (replyError) {
        // 互動已過期時無法再回覆，只能留下紀錄
        logger.warn(`Could not report the error to the user: ${replyError.message}`);
    }
}

module.exports = {
    name: 'interactionCreate',
    async execute(interaction, client) {
        applyLang(interaction);
        try {
            if (interaction.isChatInputCommand()) await handleCommand(interaction, client);
            else if (interaction.isButton()) await handleButton(interaction);
            else if (interaction.isModalSubmit()) await handleModal(interaction, client);
        } catch (error) {
            await reportError(interaction, error);
        }
    },
};
