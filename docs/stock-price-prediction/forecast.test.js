'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseCSV, samplePrices, score, run, network, WINDOW } = require('./forecast.js');
const settings = { trainPct: 80, horizon: 7, epochs: 16 };
const stock = samplePrices();
const csv = 'date,value\r\n' + stock.map((x) => x.date + ',' + x.value).join('\r\n');

test('CSV sample round-trip, UTF-8 BOM and CRLF', () => {
  assert.deepEqual(parseCSV('\uFEFF' + csv + '\r\n'), stock);
});
test('CSV error cases', () => {
  for (const bad of [
    'date,value\n2025-01-01,0',
    csv.replace('date', 'index'),
    csv.replace('2025-01-01', '2025-02-29'),
    csv.replace('2025-01-02', '2025-01-01'),
    csv.replace('2025-01-01', '2025-12-31'),
    csv.replace('2025-01-01,', '2025-01-01,='),
    csv.replace('2025-01-01,', '2025-01-01,1,'),
    csv.replace('2025-01-01,', '2025-01-01,1e100'),
    csv.replace(/2025-01-01,[^\r]+/, '2025-01-01,'),
    csv.repeat(4),
  ])
    assert.throws(() => parseCSV(bad));
});
test('MAE, RMSE and baseline skill are independently verifiable', () => {
  const m = score([
    { actual: 6, prediction: 3, naive: 2 },
    { actual: 7, prediction: 11, naive: 1 },
  ]);
  assert.equal(m.mae, 3.5);
  assert.equal(m.rmse, Math.sqrt(12.5));
  assert.equal(m.baseline, 5);
  assert.ok(Math.abs(m.skill - 30) < 1e-8);
});
test('constant data produce exact predictions and no division by zero', () => {
  const r = run(
    stock.map((x) => ({ ...x, value: 15 })),
    settings
  );
  assert.equal(r.metrics.skill, null);
  assert.equal(r.metrics.mae, 0);
  assert.equal(r.metrics.rmse, 0);
  assert.deepEqual(r.future, Array(7).fill(15));
});
test('rolling windows respect the horizon and use the correct naive prediction', () => {
  for (const horizon of [1, 3, 7]) {
    const r = run(stock, { ...settings, horizon });
    assert.equal(r.rows.length, stock.length - r.split - horizon + 1);
    assert.equal(r.future.length, horizon);
    r.rows.forEach((row, i) => {
      assert.equal(row.naive, stock[r.split - 1 + i].value);
      assert.equal(row.date, stock[r.split - 1 + i + horizon].date);
    });
  }
});
test('changes after an origin cannot affect predictions at or before that origin', () => {
  const a = run(stock, settings);
  const altered = stock.map((r, i) => (i >= a.split + 4 ? { ...r, value: r.value * 100 } : r));
  const b = run(altered, settings);
  for (let i = 0; i <= 4; i++) assert.equal(a.rows[i].prediction, b.rows[i].prediction);
  assert.notEqual(a.rows[5].prediction, b.rows[5].prediction);
});
test('forecast origin in a short sample equals first backtest origin for the same training set', () => {
  const short = run(stock.slice(0, 112), { ...settings, trainPct: 90 });
  const long = run(stock.slice(0, 125), settings);
  // These two runs have the same 100 training observations.
  assert.equal(short.split, long.split);
  assert.equal(short.future.at(-1), long.rows[12].prediction);
});
test('seeded runs are reproducible and no observations are mutated', () => {
  const inputs = Object.freeze(stock.map((x) => Object.freeze({ ...x })));
  const r = run(inputs, settings);
  assert.deepEqual(r, run(inputs, settings));
  assert.ok(Number.isFinite(r.metrics.mae));
});
test('limits and small samples', () => {
  const r = run(stock.slice(0, 80), { ...settings, trainPct: 90 });
  assert.equal(r.rows.length, 2);
  assert.throws(() => run(stock, { ...settings, epochs: 0 }));
  assert.throws(() => run(stock.slice(0, 50), settings));
  assert.throws(() =>
    run(
      stock.map((r) => ({ ...r, value: NaN })),
      settings
    )
  );
});
test('backpropagation matches central finite differences for every LSTM parameter', () => {
  const n = network(6),
    input = Array.from({ length: WINDOW }, (_, i) => Math.cos(i * 0.7));
  const output = () => n.forward(input, input.length),
    loss = () => 0.5 * (output() - 0.37) ** 2;
  n.backward(output() - 0.37);
  const delta = 1e-5;
  for (let i = 0; i < n.weights.length; i++) {
    const orig = n.weights[i];
    n.weights[i] = orig + delta;
    const plus = loss();
    n.weights[i] = orig - delta;
    const minus = loss();
    n.weights[i] = orig;
    assert.ok(Math.abs((plus - minus) / (2 * delta) - n.grad[i]) < 1e-7, 'gradient ' + i);
  }
});
