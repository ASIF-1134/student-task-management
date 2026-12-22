'use strict';

const fs = require('node:fs');
const { parseCSV, checkPrices, samplePrices, withLatestClose, evaluatePrices } = require('./forecast');

function parseDailyResponse(payload, ticker) {
  const meta = payload?.['Meta Data'];
  const series = payload?.['Time Series (Daily)'];
  if (!series || meta?.['2. Symbol']?.toUpperCase() !== ticker)
    throw new Error('No matching daily series. Check the symbol, provider access and request limit.');
  const items = Object.entries(series)
    .map(([date, row]) => {
      const close = row?.['4. close'];
      const valid = typeof close === 'string' && /^\d+(\.\d+)?$/.test(close);
      return { date, value: valid ? Number(close) : NaN };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  checkPrices(items);
  if (meta['3. Last Refreshed']?.slice(0, 10) !== items.at(-1).date)
    throw new Error('The latest close does not match the provider date.');
  return items;
}

async function downloadPrices(ticker, key, request = fetch) {
  if (!/^[A-Z0-9][A-Z0-9.\-]{0,24}$/.test(ticker)) throw new Error('Enter a valid stock symbol.');
  if (!key) throw new Error('Set ALPHAVANTAGE_API_KEY locally or use a CSV file.');
  const url = new URL('https://www.alphavantage.co/query');
  url.search = new URLSearchParams({ function: 'TIME_SERIES_DAILY', symbol: ticker, apikey: key });
  let payload;
  try {
    const resp = await request(url, { signal: AbortSignal.timeout(12000), redirect: 'error' });
    if (!resp.ok) throw new Error();
    payload = await resp.json();
  } catch {
    throw new Error('The daily data request failed. Retry later or supply a local CSV.');
  }
  return parseDailyResponse(payload, ticker);
}

async function main(args) {
  let source = 'Synthetic sample',
    data;
  if (!args.length) data = samplePrices();
  else if (args[0] === '--symbol' && args[1]) {
    source = args[1].trim().toUpperCase();
    data = await downloadPrices(
      source,
      process.env.ALPHAVANTAGE_API_KEY || (source === 'IBM' ? 'demo' : null)
    );
    args = args.slice(2);
  } else if (!args[0].startsWith('--')) {
    source = 'Local CSV';
    const file = args.shift();
    if (fs.statSync(file).size > 200000) throw new Error('CSV limit is 200 KB.');
    data = parseCSV(fs.readFileSync(file, 'utf8'));
  } else throw new Error('Use node forecast.js [prices.csv | --symbol IBM] [--close YYYY-MM-DD PRICE]');
  if (args.length) {
    if (args.length !== 3 || args[0] !== '--close' || !/^\d+(\.\d+)?$/.test(args[2]))
      throw new Error('Optional closing price format is --close YYYY-MM-DD PRICE');
    data = withLatestClose(data, args[1], Number(args[2]));
    source += ' with manual close';
  }
  const { latest, cutoff, split, results } = evaluatePrices(data);
  console.log(source, '·', data.length, 'observations · Last close', latest.date, latest.value);
  console.log(
    'Initial training',
    cutoff,
    '· Validation',
    split - cutoff,
    '· Held out',
    data.length - split
  );
  console.table(
    results.map((r) => ({
      steps: r.horizon,
      method: r.method,
      estimate: r.forecast > 0 ? r.forecast.toFixed(3) : 'Out of range',
      'LSTM estimate': r.lstm > 0 ? r.lstm.toFixed(3) : 'Out of range',
      tests: r.rows.length,
      'LSTM MAE': r.metrics.mae.toFixed(3),
      'Last close MAE': r.metrics.baseline.toFixed(3),
      'Selected MAE': r.testMAE.toFixed(3),
      'LSTM RMSE': r.metrics.rmse.toFixed(3),
    }))
  );
  console.log('MAE is historical mean absolute error. Check the data date. Estimates are uncertain.');
}

module.exports = { parseDailyResponse, downloadPrices, main };
