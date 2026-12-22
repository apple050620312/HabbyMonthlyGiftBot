const { test } = require('node:test');
const assert = require('node:assert/strict');
const { getNextClaimTime } = require('../src/utils/claimRules');

const utc = (...args) => Date.UTC(...args);

test('regular members can claim again at the start of the next UTC month', () => {
    assert.equal(getNextClaimTime(utc(2026, 4, 31, 23, 59), false), utc(2026, 5, 1));
    assert.equal(getNextClaimTime(utc(2026, 11, 3, 8), false), utc(2027, 0, 1));
});

test('boosters who claimed in the first half can claim again from the 16th 00:00 UTC', () => {
    assert.equal(getNextClaimTime(utc(2026, 4, 3, 20, 30), true), utc(2026, 4, 16));
});

test('boosters who claimed from the 16th on wait for the next month', () => {
    assert.equal(getNextClaimTime(utc(2026, 4, 16), true), utc(2026, 5, 1));
});
