const Database = require('better-sqlite3');
const logger = require('../utils/logger');

const CODE_TABLES = ['codes', 'nitro_codes'];
const BYTES_PER_MB = 1000 * 1000;

let db;
// 已配給某次領取、但 API 尚未回應的兌換碼
const reservedCodes = new Set();

function init(file = 'database.sqlite') {
    db = new Database(file);
    reservedCodes.clear();
    // Enable WAL mode for better concurrency
    db.pragma('journal_mode = WAL');

    db.exec("CREATE TABLE IF NOT EXISTS codes (code TEXT NOT NULL UNIQUE ON CONFLICT IGNORE, used BOOL DEFAULT FALSE)");
    db.exec("CREATE TABLE IF NOT EXISTS nitro_codes (code TEXT NOT NULL UNIQUE ON CONFLICT IGNORE, used BOOL DEFAULT FALSE)");
    db.exec("CREATE TABLE IF NOT EXISTS players (discordid TEXT NOT NULL, playerid TEXT NOT NULL, code TEXT NOT NULL, date DATETIME DEFAULT CURRENT_TIMESTAMP)");

    for (const table of CODE_TABLES) {
        const columns = db.pragma(`table_info(${table})`).map(column => column.name);
        if (!columns.includes('active_month')) {
            db.exec(`ALTER TABLE ${table} ADD COLUMN active_month TEXT DEFAULT NULL`);
        }
        db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_month ON ${table}(active_month, used)`);
    }
    db.exec("CREATE INDEX IF NOT EXISTS idx_players_discordid ON players(discordid, date)");
    db.exec("CREATE INDEX IF NOT EXISTS idx_players_playerid ON players(playerid, date)");

    logger.info("Database initialized and tables verified.");
}

function close() {
    if (db) {
        db.close();
        db = undefined;
        logger.info("Database connection closed.");
    }
}

function assertCodeTable(table) {
    if (!CODE_TABLES.includes(table)) throw new Error("Invalid table");
}

const tableForType = (type) => type === 'nitro' ? 'nitro_codes' : 'codes';

/** 目前的 UTC 月份（YYYY-MM），兌換碼以此決定是否生效。 */
const getCurrentMonth = () => new Date().toISOString().slice(0, 7);

// --- Codes ---

// Add codes from array, returns how many were actually new
function addCodes(codeArray, type = 'normal', activeMonth = null) {
    const table = tableForType(type);
    const insert = db.prepare(`INSERT INTO ${table} (code, active_month) VALUES (?, ?)`);

    return db.transaction(() => {
        let added = 0;
        for (const code of codeArray) {
            const trimmed = code?.trim();
            if (trimmed) added += insert.run(trimmed, activeMonth).changes;
        }
        // Auto-Heal: If any of these uploaded codes were already claimed by a player in the past, instantly mark them as used!
        db.prepare(`UPDATE ${table} SET used=TRUE WHERE used=FALSE AND code IN (SELECT code FROM players)`).run();
        return added;
    })();
}

// Remove unused codes for a specific month ('active' = legacy codes without a month)
function removeMonthCodes(type, month) {
    return db.prepare(`DELETE FROM ${tableForType(type)} WHERE used=FALSE AND active_month IS ?`)
        .run(month === 'active' ? null : month).changes;
}

/** 隨機保留一組本月未使用的兌換碼；用完必須呼叫 releaseCode。沒有可用的碼時回傳 null。 */
function reserveCode(table) {
    assertCodeTable(table);
    // 多取「已保留數量」筆，就一定能避開所有保留中的碼
    const row = db.prepare(`SELECT code FROM ${table} WHERE used=FALSE AND active_month = ? ORDER BY RANDOM() LIMIT ?`)
        .all(getCurrentMonth(), reservedCodes.size + 1)
        .find(({ code }) => !reservedCodes.has(code));
    if (!row) return null;

    reservedCodes.add(row.code);
    return row.code;
}

function releaseCode(code) {
    reservedCodes.delete(code);
}

function markCodeUsed(table, code) {
    assertCodeTable(table);
    return db.prepare(`UPDATE ${table} SET used=TRUE WHERE code = ?`).run(code);
}

/** 刪除過期月份（以及沒有月份的舊資料）的兌換碼；領取紀錄不受影響。 */
function purgeExpiredCodes() {
    return CODE_TABLES.reduce((total, table) => total
        + db.prepare(`DELETE FROM ${table} WHERE active_month < ? OR active_month IS NULL`).run(getCurrentMonth()).changes, 0);
}

function getStats() {
    const [codes, nitro] = CODE_TABLES.map(table => db.prepare(`
        SELECT active_month, count(*) AS count, sum(used=0) AS left
        FROM ${table} WHERE active_month >= ? GROUP BY active_month
    `).all(getCurrentMonth()));
    return { codes, nitro };
}

/** 把 getStats 的各月資料加總。 */
function sumStats(rows) {
    const left = rows.reduce((sum, row) => sum + row.left, 0);
    const count = rows.reduce((sum, row) => sum + row.count, 0);
    return { left, count, percent: count > 0 ? Math.round(left / count * 100) : 0 };
}

function logStats() {
    const stats = getStats();
    for (const [label, rows] of [['Normal', stats.codes], ['Nitro', stats.nitro]]) {
        const { left, count, percent } = sumStats(rows);
        logger.info(`${label} codes remaining: ${percent}% (${left} / ${count})`);
    }
}

// --- Claims ---

function getPlayerHistory(discordId) {
    return db.prepare('SELECT * FROM players WHERE discordid=? ORDER BY date DESC').all(discordId);
}

function getPlayerHistoryById(playerId) {
    return db.prepare('SELECT * FROM players WHERE playerid=? ORDER BY date DESC').all(playerId);
}

function getLastClaim(discordId, playerId) {
    return db.prepare('SELECT * FROM players WHERE discordid=? OR playerid=? ORDER BY date DESC LIMIT 1').get(discordId, playerId);
}

function getLastPlayerId(discordId) {
    return db.prepare('SELECT * FROM players WHERE discordid=? ORDER BY date DESC LIMIT 1').get(discordId);
}

function recordClaim(discordId, playerId, code) {
    return db.prepare(`INSERT INTO players(discordid, playerid, code, date) VALUES(?, ?, ?, ?)`).run(discordId, playerId, code, Date.now());
}

/** 領取成功：標記兌換碼與寫入紀錄必須同時成立。 */
function completeClaim(discordId, playerId, table, code) {
    db.transaction(() => {
        markCodeUsed(table, code);
        recordClaim(discordId, playerId, code);
    })();
}

// --- Maintenance ---

const pragmaValue = (name) => db.pragma(name, { simple: true });
const getSizeBytes = () => pragmaValue('page_count') * pragmaValue('page_size');
const getUsedBytes = () => (pragmaValue('page_count') - pragmaValue('freelist_count')) * pragmaValue('page_size');
const toMb = (bytes) => (bytes / BYTES_PER_MB).toFixed(2);

const getSizeMb = () => toMb(getSizeBytes());

/** 回傳完整的資料庫映像（包含還在 WAL、尚未寫回主檔案的資料）。 */
const createBackup = () => db.serialize();

/**
 * 從最舊的月份開始刪除領取紀錄，直到資料庫小於目標大小。
 * 本月紀錄是領取冷卻的依據，永遠不會刪除。
 */
function purgeOldData(targetSizeMb) {
    const targetBytes = targetSizeMb * BYTES_PER_MB;
    const result = { initialSize: getSizeMb(), finalSize: getSizeMb(), deletedMonths: [] };
    if (getSizeBytes() <= targetBytes) return result;

    const now = new Date();
    const currentMonthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);

    while (getUsedBytes() > targetBytes) {
        const oldest = db.prepare('SELECT date FROM players WHERE date < ? ORDER BY date ASC LIMIT 1').get(currentMonthStart);
        if (!oldest) {
            logger.warn(`Database is still ${toMb(getUsedBytes())}MB after purging; only current data is left.`);
            break;
        }

        const date = new Date(oldest.date);
        const nextMonthStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
        const { changes } = db.prepare('DELETE FROM players WHERE date < ?').run(nextMonthStart);
        result.deletedMonths.push(`${date.toISOString().slice(0, 7)} (${changes} rows)`);
    }

    // Reclaim the freed space, then flush the WAL so the file on disk really shrinks
    db.exec('VACUUM');
    db.pragma('wal_checkpoint(TRUNCATE)');

    result.finalSize = getSizeMb();
    logger.info(`Purged old claims: ${result.deletedMonths.join(', ') || 'none'}. Size: ${result.initialSize}MB -> ${result.finalSize}MB`);
    return result;
}

module.exports = {
    init,
    close,
    getDb: () => db,
    getCurrentMonth,

    addCodes,
    removeMonthCodes,
    reserveCode,
    releaseCode,
    markCodeUsed,
    purgeExpiredCodes,
    getStats,
    sumStats,
    logStats,

    getPlayerHistory,
    getPlayerHistoryById,
    getLastClaim,
    getLastPlayerId,
    recordClaim,
    completeClaim,

    getSizeMb,
    createBackup,
    purgeOldData,
};
