const {
    ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle,
    MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle,
} = require('discord.js');
const config = require('../config');
const db = require('../database/db');
const habbyService = require('../services/habbyService');
const logger = require('../utils/logger');
const { getNextClaimTime, getCodeTable } = require('../utils/claimRules');

/*
 * 流程：ID 表單 → 驗證碼圖片與按鈕 → 驗證碼表單 → 兌換
 * 狀態存在 customId 裡，用 | 分隔；兌換碼放最後，因此內容可以包含任何字元。
 *   idModal|<code>                          （code 留空 = 從資料庫領取每月兌換碼）
 *   captcha|<playerId>|<captchaId>|<code>
 */
const ID_MODAL_PREFIX = 'idModal|';
const CAPTCHA_PREFIX = 'captcha|';
const CAPTCHA_PATTERN = /^captcha\|(\d+)\|([^|]+)\|(.*)$/s;
// Discord 的 customId 上限為 100 字元，需預留玩家 ID 與 captchaId 的空間
const MAX_CODE_LENGTH = 40;

// 正在領取每月兌換碼的 Discord 使用者與玩家 ID，避免同時送出而重複領取
const activeClaims = new Set();

const isBooster = (interaction) => config.isTrustedGuild(interaction.guildId)
    && Boolean(interaction.member?.premiumSinceTimestamp);

function sendLog(client, content) {
    // 內容含使用者輸入，一律禁止提及任何人
    client.channels.cache.get(config.logChannel)
        ?.send({ content, allowedMentions: { parse: [] } })
        .catch(error => logger.error(`Failed to send to log channel: ${error.message}`));
}

/** 仍在冷卻時告知使用者並回傳 true。 */
async function rejectIfOnCooldown(interaction, playerId) {
    const lastClaim = db.getLastClaim(interaction.user.id, playerId);
    if (!lastClaim?.date) return false;

    const nextClaim = getNextClaimTime(lastClaim.date, isBooster(interaction));
    if (nextClaim <= Date.now()) return false;

    const unix = nextClaim / 1000;
    await interaction.editReply({ content: interaction.__('cant_claim_until', `<t:${unix}:f> <t:${unix}:R>`) });
    return true;
}

// --- Step 1: player ID ---

async function presentIdModal(interaction, code = '') {
    const playerIdInput = new TextInputBuilder()
        .setCustomId('playerId')
        .setLabel(interaction.__('enter_id'))
        .setMinLength(4)
        .setMaxLength(10)
        .setStyle(TextInputStyle.Short);

    const lastPlayer = db.getLastPlayerId(interaction.user.id);
    if (lastPlayer?.playerid) playerIdInput.setValue(lastPlayer.playerid);

    await interaction.showModal(new ModalBuilder()
        .setCustomId(`${ID_MODAL_PREFIX}${code}`)
        .setTitle(interaction.__('enter_id'))
        .addComponents(new ActionRowBuilder().addComponents(playerIdInput)));
}

async function handleIdSubmit(interaction) {
    await interaction.reply({ content: interaction.__('checking'), flags: MessageFlags.Ephemeral });

    const code = interaction.customId.slice(ID_MODAL_PREFIX.length);
    const playerId = interaction.fields.getTextInputValue('playerId').trim();
    // 拒絕開頭的 0，避免同一位玩家以不同寫法繞過冷卻
    if (!/^[1-9]\d*$/.test(playerId)) {
        return await interaction.editReply({ content: interaction.__('invalid_id', playerId) });
    }

    // 指定的兌換碼是公開碼，不受每月領取限制
    if (!code && await rejectIfOnCooldown(interaction, playerId)) return;

    await interaction.editReply({ content: interaction.__('fetching_captcha') });
    await presentCaptcha(interaction, playerId, code);
}

// --- Step 2: captcha ---

async function presentCaptcha(interaction, playerId, code, notice = '') {
    const captchaId = await habbyService.generateCaptcha();
    const image = captchaId && await habbyService.getCaptchaImage(captchaId);
    if (!image) {
        return await interaction.editReply({ content: interaction.__('get_captcha_fail') });
    }

    const answerButton = new ButtonBuilder()
        .setCustomId(`${CAPTCHA_PREFIX}${playerId}|${captchaId}|${code}`)
        .setLabel(interaction.__('answer_captcha'))
        .setStyle(ButtonStyle.Primary);

    await interaction.editReply({
        content: [notice, interaction.__('answer_captcha_below')].filter(Boolean).join('\n'),
        files: [new AttachmentBuilder(image, { name: 'captcha.png' })],
        components: [new ActionRowBuilder().addComponents(answerButton)],
    });
}

async function presentCaptchaModal(interaction) {
    const captchaInput = new TextInputBuilder()
        .setCustomId('captcha')
        .setLabel(interaction.__('whats_captcha_answer'))
        .setMinLength(4)
        .setMaxLength(4)
        .setStyle(TextInputStyle.Short);

    await interaction.showModal(new ModalBuilder()
        .setCustomId(interaction.customId) // Pass through so we preserve params
        .setTitle(interaction.__('answer_captcha'))
        .addComponents(new ActionRowBuilder().addComponents(captchaInput)));
}

// --- Step 3: redeem ---

async function handleCaptchaSubmit(interaction, client) {
    const [, playerId, captchaId, code] = interaction.customId.match(CAPTCHA_PATTERN);
    await interaction.update({ content: interaction.__('checking_captcha'), components: [], files: [] });

    const answer = interaction.fields.getTextInputValue('captcha');
    if (!/^\d{4}$/.test(answer)) {
        return await presentCaptcha(interaction, playerId, code, interaction.__('invalid_captcha'));
    }

    const claim = { playerId, captchaId, answer };
    if (code) {
        await redeemCustomCode(interaction, client, claim, code);
    } else {
        await redeemMonthlyCode(interaction, client, claim);
    }
}

/** 處理兩種兌換碼共通的結果；已處理時回傳 true。 */
async function handleCommonResult(interaction, client, { playerId }, result, code, retryCode) {
    if (!result) {
        await interaction.editReply({ content: interaction.__('a_problem_occured') });
        return true;
    }

    switch (result.code) {
        case 0: // Success
            sendLog(client, `[REDEEM] Discord: <@${interaction.user.id}> \`${interaction.user.username}\` PlayerID: \`${playerId}\` Code: \`${code}\` Locale: \`${interaction.locale}\``);
            logger.info(`Redeem success Discord: ${interaction.user.username} PlayerID: ${playerId} Code: ${code} Locale: ${interaction.locale}`);
            await interaction.editReply({ content: interaction.__('congratulations') });
            return true;

        case 30001: case 20002: // Busy or Bad Captcha
            await presentCaptcha(interaction, playerId, retryCode);
            return true;

        case 20003: // Bad Player ID
            sendLog(client, `[FAIL] Bad Player ID: ${playerId}`);
            await interaction.editReply({ content: interaction.__('invalid_id', playerId) });
            return true;

        default:
            return false;
    }
}

/** 指定的兌換碼可重複使用，不標記、不記錄，也不影響每月領取。 */
async function redeemCustomCode(interaction, client, claim, code) {
    const result = await habbyService.claimGiftCodes(claim.playerId, code, claim.captchaId, claim.answer);
    if (await handleCommonResult(interaction, client, claim, result, code, code)) return;

    switch (result.code) {
        case 20402: // Already claimed, or repeatable code limit reached
            sendLog(client, `[INFO] Discord: <@${interaction.user.id}> - Custom Code ${code} already redeemed/limit.`);
            break;
        case 20401: case 20403: case 20404: case 20407: case 20409: // Bad/Expired code
            sendLog(client, `[FAIL] Manual Code Invalid/Expire \`${code}\` ${result.code}`);
            break;
    }
    await interaction.editReply({ content: interaction.__('already_redeemed') });
}

async function redeemMonthlyCode(interaction, client, claim) {
    const locks = [`user:${interaction.user.id}`, `player:${claim.playerId}`];
    if (locks.some(lock => activeClaims.has(lock))) {
        return await interaction.editReply({ content: interaction.__('a_problem_occured') });
    }
    locks.forEach(lock => activeClaims.add(lock));

    let code = null;
    try {
        if (await rejectIfOnCooldown(interaction, claim.playerId)) return;

        const table = getCodeTable(isBooster(interaction));
        code = db.reserveCode(table);
        if (!code) {
            return await interaction.editReply({ content: interaction.__('no_more_gifts') });
        }

        const result = await habbyService.claimGiftCodes(claim.playerId, code, claim.captchaId, claim.answer);
        // 先寫入資料庫再回覆，回覆失敗也不會讓人重複領取
        if (result?.code === 0) db.completeClaim(interaction.user.id, claim.playerId, table, code);
        if (await handleCommonResult(interaction, client, claim, result, code, '')) return;

        switch (result.code) {
            case 20402: // The pool contained a code that was already used
                logger.warn(`User assigned ALREADY USED code from DB: ${code}`);
                sendLog(client, `[WARN] Database gave used code ${code} to <@${interaction.user.id}>`);
                db.markCodeUsed(table, code);
                break;
            case 20401: case 20403: case 20404: case 20407: case 20409: // Bad/Expired code
                logger.warn(`Invalid code in DB: ${code}`);
                sendLog(client, `[WARN] Database contained Invalid/Expire code \`${code}\` ${result.code}`);
                db.markCodeUsed(table, code);
                break;
            default:
                logger.error(`Unknown error code: ${result.code}`);
                sendLog(client, `[ERROR] Unknown error code ${result.code} for code ${code}`);
        }
        await interaction.editReply({ content: interaction.__('something_went_wrong') });
    } finally {
        if (code) db.releaseCode(code);
        locks.forEach(lock => activeClaims.delete(lock));
    }
}

module.exports = {
    ID_MODAL_PREFIX,
    CAPTCHA_PREFIX,
    MAX_CODE_LENGTH,
    isBooster,
    presentIdModal,
    handleIdSubmit,
    presentCaptchaModal,
    handleCaptchaSubmit,
};
