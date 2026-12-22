'use strict';

// A deterministic stock-price experiment. Each step predicts a change in price.
// The generated observations are independent of the data used in the Streamlit app.
const WINDOW = 14;
const UNITS = 6;
const MAX_ROWS = 1200;

function randomSource(seed) {
  let x = seed;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

function samplePrices() {
  const rand = randomSource(1703);
  let price = 187,
    change = 0;
  const items = [];
  for (let t = 0; t < 365; t++) {
    const date = new Date(Date.UTC(2025, 0, t + 1));
    if ([0, 6].includes(date.getUTCDay())) continue;
    const noise = rand() + rand() + rand() - 1.5;
    change = 0.27 * change + 0.11 + 2.85 * noise + 0.28 * Math.sin(t / 12);
    price += change;
    items.push({ date: date.toISOString().slice(0, 10), value: Number(price.toFixed(2)) });
  }
  return items;
}

function parseCSV(text) {
  // Only a strict, two-column numeric time series is accepted.
  const rows = text
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/);
  if (!/^date\s*,\s*value$/i.test(rows.shift()?.trim() || ''))
    throw new Error('Use date,value as the first row. Use one observation per line.');
  if (rows.length < 80 || rows.length > MAX_ROWS)
    throw new Error('Provide 80 to 1,200 data rows, one observation per date.');
  let previous = '';
  return rows.map((row, i) => {
    const cells = row.split(',').map((x) => x.trim());
    const [date, raw] = cells;
    const bad = (msg) => {
      throw new Error('Row ' + (i + 2) + ': ' + msg);
    };
    if (cells.length !== 2) bad('expected two columns.');
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      bad('use a valid YYYY-MM-DD date.');
    if (date <= previous) bad('dates must be unique and in ascending order.');
    if (
      !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw) ||
      !Number.isFinite(Number(raw)) ||
      Math.abs(Number(raw)) > 1e9
    )
      bad('use a finite number between -1 billion and 1 billion.');
    previous = date;
    return { date, value: Number(raw) };
  });
}

const vector = (n) => new Float64Array(n);
const sigmoid = (x) => 1 / (1 + Math.exp(-x));

// One LSTM layer and a scalar linear head. Flattened gate rows hold
// [input weight, U recurrent weights, bias]. Gate order is i, f, o, g.
function network(seed) {
  const U = UNITS,
    width = U + 2,
    head = 4 * U * width;
  const rng = randomSource(seed);
  const weights = vector(head + U + 1);
  const grad = vector(weights.length);
  const first = vector(weights.length),
    second = vector(weights.length);
  const tape = Array.from({ length: WINDOW + 1 }, () => ({
    h: vector(U),
    c: vector(U),
    gates: vector(4 * U),
    x: 0,
  }));
  let step = 0;
  for (let i = 0; i < weights.length - 1; i++) weights[i] = (rng() - 0.5) * 1.08;
  for (let r = 0; r < 4 * U; r++) weights[(r + 1) * width - 1] = r >= U && r < 2 * U ? 1 : 0;

  function forward(input, end) {
    for (let k = 1; k <= WINDOW; k++) {
      const p = tape[k - 1],
        q = tape[k],
        g = q.gates;
      q.x = input[end - WINDOW + k - 1];
      for (let r = 0; r < 4 * U; r++) {
        const start = r * width;
        let z = weights[start] * q.x + weights[start + width - 1];
        for (let j = 0; j < U; j++) z += p.h[j] * weights[start + 1 + j];
        g[r] = r < 3 * U ? sigmoid(z) : Math.tanh(z);
      }
      for (let j = 0; j < U; j++) {
        q.c[j] = g[U + j] * p.c[j] + g[j] * g[3 * U + j];
        q.h[j] = g[2 * U + j] * Math.tanh(q.c[j]);
      }
    }
    let y = weights[head + U];
    for (let j = 0; j < U; j++) y += weights[head + j] * tape[WINDOW].h[j];
    return y;
  }

  // Backpropagate the squared error through all 14 recurrent steps.
  const dh = vector(U),
    dc = vector(U),
    dz = vector(4 * U);
  function backward(error) {
    grad[head + U] += error;
    dc.fill(0);
    for (let j = 0; j < U; j++) {
      grad[head + j] += error * tape[WINDOW].h[j];
      dh[j] = weights[head + j] * error;
    }
    for (let k = WINDOW; k > 0; k--) {
      const q = tape[k],
        p = tape[k - 1],
        g = q.gates;
      for (let j = 0; j < U; j++) {
        const i = g[j],
          f = g[U + j],
          o = g[2 * U + j],
          a = g[3 * U + j];
        const t = Math.tanh(q.c[j]);
        const d = dc[j] + dh[j] * o * (1 - t * t);
        dz[j] = d * a * i * (1 - i);
        dz[U + j] = d * p.c[j] * f * (1 - f);
        dz[2 * U + j] = dh[j] * t * o * (1 - o);
        dz[3 * U + j] = d * i * (1 - a * a);
        dc[j] = d * f;
      }
      dh.fill(0);
      for (let r = 0; r < 4 * U; r++) {
        const start = r * width;
        grad[start] += dz[r] * q.x;
        grad[start + width - 1] += dz[r];
        for (let j = 0; j < U; j++) {
          grad[start + 1 + j] += dz[r] * p.h[j];
          dh[j] += weights[start + 1 + j] * dz[r];
        }
      }
    }
  }

  function update(count) {
    step++;
    const rate = (0.012 * Math.sqrt(1 - 0.999 ** step)) / (1 - 0.9 ** step);
    for (let j = 0; j < weights.length; j++) {
      const d = Math.min(1, Math.max(-1, grad[j] / count));
      first[j] = 0.9 * first[j] + 0.1 * d;
      second[j] = 0.999 * second[j] + 0.001 * d * d;
      weights[j] -= (rate * first[j]) / (Math.sqrt(second[j]) + 1e-8);
    }
    grad.fill(0);
  }

  function fit(xs, epochs, progress) {
    const order = Array.from({ length: xs.length - WINDOW }, (_, i) => i + WINDOW);
    for (let pass = 0; pass < epochs; pass++) {
      // Shuffle only training windows. Each starts with zero hidden state.
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      let count = 0;
      for (const end of order) {
        backward(forward(xs, end) - xs[end]);
        if (++count === 16) {
          update(count);
          count = 0;
        }
      }
      if (count) update(count);
      progress(pass + 1);
    }
  }
  return { fit, forward, backward, weights, grad };
}

function score(rows) {
  if (!rows.length) throw new Error('No test observations.');
  let square = 0,
    absolute = 0,
    baseline = 0;
  for (const { actual, prediction, naive } of rows) {
    square += (actual - prediction) ** 2;
    absolute += Math.abs(actual - prediction);
    baseline += Math.abs(actual - naive);
  }
  return {
    mae: absolute / rows.length,
    rmse: Math.sqrt(square / rows.length),
    baseline: baseline / rows.length,
    skill: baseline === 0 ? null : 100 * (1 - absolute / baseline),
  };
}

function run(items, config, progress = () => {}) {
  const { trainPct, horizon, epochs } = config;
  if (![70, 80, 90].includes(trainPct) || ![1, 3, 7].includes(horizon) || ![8, 16, 32].includes(epochs))
    throw new Error('Unsupported experiment settings.');
  const y = items.map((x) => x.value);
  if (y.length < 80 || y.length > MAX_ROWS || y.some((x) => !Number.isFinite(x) || Math.abs(x) > 1e9))
    throw new Error('Expected 80 to 1,200 valid observations.');
  const split = Math.floor((y.length * trainPct) / 100);
  const diff = y.slice(1).map((value, i) => value - y[i]);
  const train = diff.slice(0, split - 1);
  const mean = train.reduce((sum, value) => sum + value, 0) / train.length;
  const sd = Math.sqrt(train.reduce((s, v) => s + (v - mean) ** 2, 0) / train.length);
  const scale = sd > 1e-10 ? sd : 1;
  const xs = diff.map((d) => (d - mean) / scale);
  const lstm = network(417);
  lstm.fit(xs.slice(0, split - 1), epochs, progress);

  // At origin j, y[j] is the most recent known observation. Diff[j] is unknown.
  function rollout(j) {
    const context = xs.slice(j - WINDOW, j);
    const path = [];
    let level = y[j];
    for (let step = 0; step < horizon; step++) {
      const change = sd > 1e-10 ? lstm.forward(context, context.length) : 0;
      context.push(change);
      level += mean + change * scale;
      path.push(level);
    }
    return path;
  }
  const rows = [];
  for (let j = split - 1; j + horizon < y.length; j++) {
    const k = j + horizon;
    rows.push({
      date: items[k].date,
      origin: items[j].date,
      actual: y[k],
      prediction: rollout(j).at(-1),
      naive: y[j],
    });
  }
  return { rows, split, metrics: score(rows), future: rollout(y.length - 1) };
}

module.exports = { run, samplePrices, parseCSV, score, network, WINDOW };

if (require.main === module) {
  const fs = require('node:fs');
  const filename = process.argv[2];
  if (filename && fs.statSync(filename).size > 200000) throw new Error('CSV limit is 200 KB.');
  const data = filename ? parseCSV(fs.readFileSync(filename, 'utf8')) : samplePrices();
  console.log(filename ? 'Local CSV' : 'Synthetic weekday closes', '·', data.length, 'observations');
  const rows = [1, 3, 7].map((horizon) => {
    const result = run(data, { trainPct: 80, horizon, epochs: 16 });
    const metrics = result.metrics;
    return {
      horizon,
      train: result.split,
      forecasts: result.rows.length,
      'LSTM MAE': metrics.mae.toFixed(3),
      'LSTM RMSE': metrics.rmse.toFixed(3),
      'Last close MAE': metrics.baseline.toFixed(3),
    };
  });
  console.table(rows);
}
