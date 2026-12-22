'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { samplePrices, parseCSV, withLatestClose, evaluatePrices, run } = require('./forecast');
const { downloadPrices, parseDailyResponse } = require('./prices-cli');
const items = samplePrices().slice(0, 100);
const payload = {
  'Meta Data': { '2. Symbol': 'TEST', '3. Last Refreshed': items.at(-1).date },
  'Time Series (Daily)': Object.fromEntries(
    [...items].reverse().map((item) => [item.date, { '4. close': String(item.value) }])
  ),
};

test('Single-symbol CSV supports both chronological directions, including Date and Close columns', () => {
  const csv =
    'Symbol,Date,Open,Close,Volume\n' +
    [...items]
      .reverse()
      .map((r) => ['TEST', r.date, 99, r.value, 600].join(','))
      .join('\n');
  assert.deepEqual(parseCSV(csv), items);
  assert.throws(() => parseCSV(csv.replace('TEST', 'OTHER')));
  assert.throws(() => parseCSV(csv.replace('Volume', 'Close')));
  assert.throws(() => parseCSV(csv.replace(items[5].value + ',600', '0,600')));
});

test('Latest close can be added or corrected without mutating the input', () => {
  const date = '2025-12-19';
  const updated = withLatestClose(items, date, 110);
  assert.equal(updated.length, 101);
  assert.equal(items.length, 100);
  const corrected = withLatestClose(updated, date, 120);
  assert.equal(corrected.length, 101);
  assert.deepEqual(corrected.at(-1), { date, value: 120 });
  assert.throws(() => withLatestClose(updated, '2025-11-10', 99));
  assert.throws(() => withLatestClose(items, '2025-06-31', 100));
  assert.throws(() => withLatestClose(items, date, -1));
});

test('Method selection uses only validation data and each test forecast uses only its own past', () => {
  const a = evaluatePrices(items);
  const b = evaluatePrices(items.map((r, i) => (i >= a.split ? { ...r, value: r.value * 2 } : r)));
  assert.equal(a.split, 80);
  assert.equal(a.cutoff, 60);
  a.results.forEach((result, i) => {
    const alt = b.results[i];
    assert.deepEqual(result.validationMetrics, alt.validationMetrics);
    assert.equal(result.method, alt.method);
    assert.equal(result.rows[0].prediction, alt.rows[0].prediction);
    assert.equal(result.rows.length, 21 - result.horizon);
    assert.deepEqual(
      result.metrics,
      run(items, { epochs: 16, horizon: result.horizon, trainPct: 80 }).metrics
    );
    const errors = result.rows
      .map((r) => Math.abs(r.actual - (result.method === 'LSTM' ? r.prediction : r.naive)))
      .sort((a, b) => a - b);
    assert.equal(result.error80, errors[Math.ceil(0.8 * errors.length) - 1]);
    assert.equal(result.testMAE, errors.reduce((a, b) => a + b, 0) / errors.length);
    assert.notEqual(result.lstm, alt.lstm);
  });
});

test('Flat prices select the baseline on a tie and have zero historical error', () => {
  const flat = items.map((r) => ({ ...r, value: 123 }));
  for (const r of evaluatePrices(flat).results) {
    assert.equal(r.method, 'Last close');
    assert.equal(r.testMAE, 0);
    assert.equal(r.forecast, 123);
  }
});

test('Daily response is sorted and tied to the requested stock and refresh date', async () => {
  assert.deepEqual(parseDailyResponse(payload, 'TEST'), items);
  assert.throws(() => parseDailyResponse(payload, 'OTHER'));
  assert.throws(() => parseDailyResponse({ Information: 'Limit reached' }, 'TEST'));
  const bad = structuredClone(payload);
  bad['Meta Data']['3. Last Refreshed'] = '2022-01-01';
  assert.throws(() => parseDailyResponse(bad, 'TEST'));
  const result = await downloadPrices('TEST', 'dummy', async (url) => {
    assert.equal(url.hostname, 'www.alphavantage.co');
    assert.equal(url.searchParams.get('symbol'), 'TEST');
    return { ok: true, json: async () => payload };
  });
  assert.deepEqual(result, items);
});

test('Missing credentials or provider errors never silently switch to simulated data', async () => {
  await assert.rejects(downloadPrices('TEST', ''), /API_KEY/);
  await assert.rejects(
    downloadPrices('TEST', 'dummy', async () => {
      throw new Error('dummy');
    }),
    /request failed/
  );
  await assert.rejects(
    downloadPrices('TEST', 'dummy', async () => ({ ok: true, json: async () => ({}) })),
    /No matching/
  );
});
