const {
    ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
    ModalBuilder, TextInputBuilder, TextInputStyle,
} = require('discord.js');
const { MAX_CODE_LENGTH } = require('./claimFlow');

const FORM_PREFIX = 'btnModal-';
// 已張貼在頻道裡的按鈕會用到這兩個 ID，不可更改
const MONTHLY_BUTTON_ID = 'getCode';
const CUSTOM_BUTTON_PREFIX = 'manualRedeem-';

const MAX_BUTTONS = 25;
const BUTTONS_PER_ROW = 5;

const inputRow = (id, label, style, maxLength) => new ActionRowBuilder().addComponents(
    new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setMaxLength(maxLength).setRequired(true)
);

async function presentMonthlyForm(interaction, channelId) {
    await interaction.showModal(new ModalBuilder()
        .setCustomId(`${FORM_PREFIX}monthly-${channelId}`)
        .setTitle('Monthly Button Form')
        .addComponents(
            inputRow('message', 'Message Content', TextInputStyle.Paragraph, 2000),
            inputRow('label', 'Button Label', TextInputStyle.Short, 80),
        ));
}

async function presentCustomForm(interaction, channelId, messageId) {
    await interaction.showModal(new ModalBuilder()
        .setCustomId(`${FORM_PREFIX}custom-${channelId}-${messageId || 'NONE'}`)
        .setTitle('Custom Buttons Form')
        .addComponents(
            inputRow('message', 'Message Content', TextInputStyle.Paragraph, 2000),
            inputRow('codes', 'Codes (comma separated)', TextInputStyle.Paragraph, 4000),
        ));
}

async function handleFormSubmit(interaction) {
    const [, type, channelId, messageId] = interaction.customId.split('-');
    const replyPrivately = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

    const channel = interaction.guild.channels.cache.get(channelId);
    if (!channel) return await replyPrivately('Channel not found.');

    if (type === 'monthly') {
        await postMonthlyButton(interaction, channel);
    } else if (type === 'custom') {
        await postCustomButtons(interaction, channel, messageId, replyPrivately);
    }
}

async function postMonthlyButton(interaction, channel) {
    const button = new ButtonBuilder()
        .setCustomId(MONTHLY_BUTTON_ID)
        .setLabel(interaction.fields.getTextInputValue('label'))
        .setStyle(ButtonStyle.Primary);

    await channel.send({
        content: interaction.fields.getTextInputValue('message'),
        components: [new ActionRowBuilder().addComponents(button)],
    });
    await interaction.reply({ content: interaction.__('posted_success') });
}

async function postCustomButtons(interaction, channel, messageId, replyPrivately) {
    const content = interaction.fields.getTextInputValue('message');
    // 同一則訊息不能有重複的 customId，因此先去除重複的碼
    const codes = [...new Set(interaction.fields.getTextInputValue('codes').split(',').map(c => c.trim()).filter(Boolean))];

    if (codes.length === 0) return await replyPrivately(interaction.__('no_valid_codes'));
    if (codes.length > MAX_BUTTONS) return await replyPrivately(interaction.__('max_codes_limit'));

    const tooLong = codes.find(code => code.length > MAX_CODE_LENGTH);
    if (tooLong) return await replyPrivately(`Code is too long (max ${MAX_CODE_LENGTH} characters): \`${tooLong.slice(0, 100)}\``);

    const components = [];
    for (let i = 0; i < codes.length; i += BUTTONS_PER_ROW) {
        components.push(new ActionRowBuilder().addComponents(
            codes.slice(i, i + BUTTONS_PER_ROW).map(code => new ButtonBuilder()
                .setCustomId(`${CUSTOM_BUTTON_PREFIX}${code}`)
                .setLabel(code)
                .setStyle(ButtonStyle.Success))
        ));
    }

    if (messageId === 'NONE') {
        await channel.send({ content, components });
        return await interaction.reply({ content: interaction.__('posted_buttons', codes.length) });
    }

    try {
        const message = await channel.messages.fetch(messageId);
        await message.edit({ content, components });
    } catch (error) {
        return await replyPrivately(`Failed to edit message: ${error.message}`);
    }
    await interaction.reply({ content: interaction.__('edited_success') });
}

module.exports = {
    FORM_PREFIX,
    MONTHLY_BUTTON_ID,
    CUSTOM_BUTTON_PREFIX,
    presentMonthlyForm,
    presentCustomForm,
    handleFormSubmit,
};
