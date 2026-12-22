// 每月 16 日起，加成者（booster）可以再領一次
const BOOSTER_DAY = 16;

/** 依上次領取時間（毫秒）算出下次可領取的時間（毫秒），一律以 UTC 計算。 */
function getNextClaimTime(lastClaimMs, isBooster) {
    const last = new Date(lastClaimMs);
    const year = last.getUTCFullYear();
    const month = last.getUTCMonth();

    return isBooster && last.getUTCDate() < BOOSTER_DAY
        ? Date.UTC(year, month, BOOSTER_DAY)
        : Date.UTC(year, month + 1, 1);
}

/** 加成者在後半月使用 nitro 碼池，其餘情況使用一般碼池。 */
function getCodeTable(isBooster, now = new Date()) {
    return isBooster && now.getUTCDate() >= BOOSTER_DAY ? 'nitro_codes' : 'codes';
}

module.exports = { getNextClaimTime, getCodeTable };
