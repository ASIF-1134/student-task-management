'use strict';

(() => {
  const { samplePrices, parseCSV, evaluatePrices, withLatestClose } = window.priceTools;
  const $ = (id) => document.getElementById(id);
  const number = (x) =>
    x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const estimate = (x) => (x > 0 ? number(x) : 'Out of range');
  let data,
    report,
    step = 0;
  const day = new Date();
  const today = new Date(day.getTime() - day.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  $('date').max = today;

  function plot() {
    if (!report) return;
    const rows = report.results[step].rows;
    const svg = $('series');
    const width = Math.max(250, svg.clientWidth);
    const height = width < 600 ? 210 : 255;
    const values = rows.flatMap((r) => [r.actual, r.prediction, r.naive]);
    const top = Math.max(...values),
      bottom = Math.min(...values),
      span = top - bottom || Math.max(0.01, Math.abs(top) * 0.01);
    const min = bottom - 0.08 * span,
      max = top + 0.08 * span;
    const left = width < 560 ? 62 : 88,
      right = width - 10;
    const x = (i) => left + ((right - left) * i) / (rows.length - 1);
    const y = (v) => 10 + ((height - 44) * (max - v)) / (max - min);
    const label = (v) =>
      v !== 0 && (Math.abs(v) >= 1e6 || Math.abs(v) < 0.01)
        ? v.toExponential(1)
        : String(+v.toFixed(2));
    const parts = [];
    for (let i = 0; i <= 4; i++) {
      const v = min + ((max - min) * i) / 4;
      parts.push(
        `<path stroke="#e2e8f2" d="M${left} ${y(v)}H${right}"/><text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${label(v)}</text>`
      );
    }
    const ticks = width < 550 ? 2 : 5;
    for (let i = 0; i <= ticks; i++) {
      const j = Math.round((i * (rows.length - 1)) / ticks);
      const date = new Date(rows[j].date).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      });
      parts.push(
        `<text x="${x(j)}" y="${height - 9}" text-anchor="${i === 0 ? 'start' : i === ticks ? 'end' : 'middle'}">${date}</text>`
      );
    }
    for (const [key, color] of [
      ['naive', '#af621d'],
      ['prediction', '#244bc0'],
      ['actual', '#0c746b'],
    ]) {
      const points = rows.map((r, i) => x(i) + ',' + y(r[key])).join(' ');
      parts.push(
        `<polyline fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" ${key === 'naive' ? 'stroke-dasharray="6 4"' : ''} points="${points}"/>`
      );
    }
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.innerHTML = '<g font-size="12" fill="#536579">' + parts.join('') + '</g>';
  }

  function select(i) {
    step = i;
    document
      .querySelectorAll('[data-step]')
      .forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.step === i)));
    const r = report.results[i];
    $('details').innerHTML = [
      ['LSTM', 'mae', r.lstm],
      ['Last close', 'baseline', report.latest.value],
    ]
      .map(
        ([name, key, price]) =>
          `<tr><td>${name}</td><td>${number(r.validationMetrics[key])}</td><td>${number(r.metrics[key])}</td><td>${estimate(price)}</td></tr>`
      )
      .join('');
    const comparison =
      r.metrics.mae < r.metrics.baseline
        ? 'LSTM had the lower test error.'
        : r.metrics.mae > r.metrics.baseline
          ? 'Last close had the lower test error.'
          : 'The two test errors were equal.';
    $('decision').textContent =
      `The validation period selected ${r.method}. ${comparison} Across ${r.rows.length} test forecasts, at least 80% of the selected method’s absolute errors were at or below ${number(r.error80)}.`;
    plot();
  }

  async function render(input, mode) {
    const buttons = document.querySelectorAll('button');
    buttons.forEach((b) => (b.disabled = true));
    $('status').textContent = '';
    $('origin').textContent = 'Training and checking the forecasts…';
    await new Promise((resolve) => setTimeout(resolve, 25));
    try {
      const next = evaluatePrices(input);
      report = next;
      data = input;
      const synthetic = mode === 'Simulated prices';
      $('source').textContent = mode;
      $('update').hidden = synthetic;
      $('origin').textContent =
        `${data.length} closes · Latest observation ${report.latest.date} · Last close ${number(report.latest.value)}`;
      $('date').min = report.latest.date;
      $('date').value = today;
      $('price').value = '';
      $('tiles').innerHTML = report.results
        .map(
          (r) =>
            `<div class="tile"><div class="row"><b>+${r.horizon} ${r.horizon === 1 ? 'step' : 'steps'}</b><span class="tag">${r.method}</span></div><strong>${estimate(r.forecast)}</strong><small>Test MAE ${number(r.testMAE)}</small></div>`
        )
        .join('');
      $('split').textContent =
        `First ${report.cutoff} rows for training, then ${report.split - report.cutoff} for method selection and the last ${data.length - report.split} for testing. The forward LSTM estimate uses a separate fit on all ${data.length} rows.`;
      select(step);
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  }

  function download(filename, csv) {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $('sample').onclick = () =>
    download(
      'simulated-closes.csv',
      'Date,Close\n' +
        samplePrices()
          .map((r) => r.date + ',' + r.value)
          .join('\n')
    );
  $('export').onclick = () => {
    const r = report.results[step];
    download(
      'backtest-' + r.horizon + '-steps.csv',
      'origin,date,observed,lstm,last_close,selected_method\n' +
        r.rows
          .map((x) => [x.origin, x.date, x.actual, x.prediction, x.naive, r.method].join(','))
          .join('\n')
    );
  };
  $('reset').onclick = () => render(samplePrices(), 'Simulated prices');
  $('import').onclick = () => $('file').click();
  $('file').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    try {
      if (file.size > 200000) throw new Error('The CSV exceeds 200 KB.');
      const input = parseCSV(await file.text());
      if (input.at(-1).date > today) throw new Error('The CSV includes a future date.');
      await render(input, 'Imported CSV');
    } catch (e) {
      $('status').textContent = e.message + ' Previous results remain visible.';
    }
  };
  $('update').onsubmit = (e) => {
    e.preventDefault();
    try {
      const revised = withLatestClose(data, $('date').value, Number($('price').value));
      render(revised, 'Imported CSV with manual close');
    } catch (e) {
      $('status').textContent = e.message;
    }
  };
  document.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => select(+b.dataset.step)));
  window.addEventListener('resize', plot);
  render(samplePrices(), 'Simulated prices');
})();
