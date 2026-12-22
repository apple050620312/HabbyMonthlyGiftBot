const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { applyLang } = require('../src/utils/i18n');

const dir = path.join(__dirname, '../locales');
const locales = Object.fromEntries(fs.readdirSync(dir)
    .map(f => [path.basename(f, '.json'), JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))]));

const translate = (locale, ...args) => {
    const target = { locale };
    applyLang(target);
    return target.__(...args);
};

test('Discord locales resolve to the matching file', () => {
    for (const [discord, file] of [['id', 'id'], ['zh-TW', 'zh'], ['pt-BR', 'pt'], ['es-419', 'es'], ['en-GB', 'en'], ['ja', 'ja']]) {
        assert.equal(translate(discord, 'checking'), locales[file].checking, discord);
    }
});

test('unsupported or missing locales fall back to English', () => {
    assert.equal(translate('sv-SE', 'checking'), locales.en.checking);
    assert.equal(translate(undefined, 'checking'), locales.en.checking);
});

test('placeholders are filled in', () => {
    assert.equal(translate('en-US', 'invalid_id', '42'), 'Invalid Player ID `42`. Please check again.');
});

test('every locale has the same keys and placeholders as English', () => {
    const slots = (s) => (s.match(/%s/g) || []).length;
    for (const [name, strings] of Object.entries(locales)) {
        assert.deepEqual(Object.keys(strings).sort(), Object.keys(locales.en).sort(), name);
        for (const key of Object.keys(strings)) assert.equal(slots(strings[key]), slots(locales.en[key]), `${name}.${key}`);
    }
});

test('modal titles and labels fit the 45 character Discord limit', () => {
    for (const [name, strings] of Object.entries(locales)) {
        for (const key of ['enter_id', 'answer_captcha', 'whats_captcha_answer']) {
            assert.ok(strings[key].length <= 45, `${name}.${key} is ${strings[key].length}`);
        }
    }
});
