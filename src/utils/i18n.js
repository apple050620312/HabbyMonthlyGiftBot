const fs = require('fs');
const path = require('path');
const { format } = require('util');

const DEFAULT_LOCALE = 'en';
const localesPath = path.join(__dirname, '../../locales');

// 啟動時載入一次；檔名對應 Discord locale 的語言部分（zh-TW → zh.json）
const catalogs = new Map(
    fs.readdirSync(localesPath)
        .filter(file => file.endsWith('.json'))
        .map(file => [path.basename(file, '.json'), JSON.parse(fs.readFileSync(path.join(localesPath, file), 'utf8'))])
);

function applyLang(target) {
    const language = (target.locale || DEFAULT_LOCALE).split('-')[0];
    const fallback = catalogs.get(DEFAULT_LOCALE);
    const catalog = catalogs.get(language) || fallback;

    target.__ = (key, ...args) => format(catalog[key] ?? fallback[key] ?? key, ...args);
}

module.exports = { applyLang };
