const axios = require('axios');
const sharp = require('sharp');
const config = require('../config');
const logger = require('../utils/logger');

const CAPTCHA_TIMEOUT = 30 * 1000;
// 領取逾時後無法得知伺服器端是否已成功，因此保留較長的等待時間
const CLAIM_TIMEOUT = 5 * 60 * 1000;

/** API_HOST 可以帶或不帶 http(s)://，也可以包含子路徑。 */
function apiUrl(endpoint) {
    if (!config.host) throw new Error('API_HOST is missing. Please check your .env file.');
    const base = /^https?:\/\//.test(config.host) ? config.host : `https://${config.host}`;
    return `${base.replace(/\/+$/, '')}/api/v1/${endpoint}`;
}

function logFailure(action, err) {
    const detail = err.response
        ? `(${err.response.status}): ${Buffer.isBuffer(err.response.data) ? err.response.data.toString() : JSON.stringify(err.response.data)}`
        : `: ${err.message || err}`;
    logger.error(`Error ${action} ${detail}`);
}

async function generateCaptcha() {
    try {
        const { data } = await axios.post(apiUrl('captcha/generate'), undefined, { timeout: CAPTCHA_TIMEOUT });
        if (data?.code === 0) return data.data.captchaId;
        logger.error(`Error generating captcha: unexpected response ${JSON.stringify(data)}`);
    } catch (err) {
        logFailure('generating captcha', err);
    }
    return null;
}

async function getCaptchaImage(captchaId) {
    try {
        const { data } = await axios.get(apiUrl(`captcha/image/${encodeURIComponent(captchaId)}`), {
            responseType: 'arraybuffer',
            timeout: CAPTCHA_TIMEOUT,
        });
        // The original image is transparent, which is unreadable in Discord's dark mode
        return await sharp(data).flatten({ background: '#ffffff' }).png().toBuffer();
    } catch (err) {
        logFailure('fetching captcha image', err);
    }
    return null;
}

/** 回傳 API 的完整回應 { code, msg }；請求失敗時回傳 null。 */
async function claimGiftCodes(playerId, giftCode, captchaId, captcha) {
    try {
        const { data } = await axios.post(
            apiUrl('giftcode/claim'),
            { userId: playerId, giftCode, captchaId, captcha },
            { timeout: CLAIM_TIMEOUT },
        );
        return data || null;
    } catch (err) {
        logFailure('claiming gift code', err);
    }
    return null;
}

module.exports = {
    generateCaptcha,
    getCaptchaImage,
    claimGiftCodes,
};
