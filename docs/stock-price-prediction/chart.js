'use strict';

const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { samplePrices, run } = require('./forecast');

const { rows } = run(samplePrices(), { trainPct: 80, horizon: 3, epochs: 16 });
const x = (index) => 68 + (index * 860) / (rows.length - 1);
const y = (price) => 326 - (price - 220) * 4.7;
const points = (key) => rows.map((row, i) => x(i).toFixed(1) + ',' + y(row[key]).toFixed(1)).join(' ');
const date = (index) =>
  new Date(rows[index].date).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 970 406" role="img">
<title>Three-step forecasts against simulated stock prices</title>
<desc>51 forecasts made from earlier observations. The LSTM and last close track the general trend but miss the drop in late December.</desc>
<rect width="970" height="406" rx="14" fill="#f7f9fc"/>
<g font-family="Arial, sans-serif" fill="#16294b">
<text x="26" y="36" font-size="23" font-weight="bold">Three steps ahead</text>
<text x="26" y="62" font-size="15" fill="#52627b">51 forecasts · Synthetic closing prices · 2025</text>
<g font-size="15" fill="#4a5971">
${[220, 230, 240, 250, 260, 270]
  .map(
    (tick) => `
  <text x="54" y="${y(tick) + 5}" text-anchor="end">${tick}</text>
  <path stroke="#dae1ec" d="M68 ${y(tick)}H928"/>`
  )
  .join('')}
${[0, 10, 20, 30, 40, 50]
  .map((i) => `<text x="${x(i)}" y="355" text-anchor="middle">${date(i)}</text>`)
  .join('')}
<text x="498" y="389" text-anchor="middle">Forecast target date</text>
</g>
${[
  ['naive', '#ac660d', 'Last close', 771],
  ['prediction', '#1f60ca', 'LSTM', 649],
  ['actual', '#0d705d', 'Observed', 500],
]
  .map(
    ([
      key,
      color,
      label,
      left,
    ]) => `<g stroke="${color}" stroke-width="3" stroke-linejoin="round" ${key === 'naive' ? 'stroke-dasharray="6 5"' : ''}>
  <line x1="${left}" y1="45" x2="${left + 31}" y2="45"/>
  <polyline points="${points(key)}" fill="none"/>
  </g><text x="${left + 39}" y="50" font-size="16">${label}</text>`
  )
  .join('')}
</g></svg>`;
writeFileSync(join(__dirname, 'forecast.svg'), svg + '\n');
