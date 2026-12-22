# Stock Price Prediction using LSTM

**Asif Ahamed S**

I built a stock price forecasting application in Python. I prepared historical closing prices, trained a long short-term memory (LSTM) model and built a Streamlit interface to display the forecasts.

The original app requires a login. This public version runs independently in JavaScript. You can compare the LSTM against a forecast that repeats the most recent close, then check the error on later prices. The bundled sample is simulated.

## Try it in a browser

Download the repository, extract it and open [index.html](index.html) in this folder. Keep `forecast.js` and `viewer.js` alongside it. The browser version runs locally without a sign-in or API key.

1. Choose **1 step**, **3 steps** or **7 steps** to compare the predictions and actual prices on the same dates.
2. Choose **Import CSV** for your own history. Supply prices for one stock in chronological or reverse order. The file stays in your browser.
3. Enter the latest closing date and price, then choose **Update estimates**. A matching date corrects the latest row. A later date appends a new close. After 1,200 rows the oldest row drops out.
4. Use **Export test predictions** to inspect the individual forecasts. Refreshing the page clears the current import.

Use 80 to 1,200 observations in a CSV up to 200 KB. Use `Date,Close` or `date,value` with YYYY-MM-DD dates. Simple OHLCV files work too. Avoid thousands separators and quoted commas. Use the same price basis throughout. A single quote does not contain the price history needed by this model.

## Does the model improve on the last closing price?

A forecast can look convincing just by following yesterday’s price. To see whether the model adds anything, the example compares it with a simple rule that repeats the last known close. Both methods get exactly the same information at each forecast date.

![Three-step forecasts showing the LSTM, last close and observed synthetic prices across 51 target dates](forecast.svg)

The first prediction in the chart uses observations through 17 October. Three observations later, on 22 October, the simulated price was **224.08**. The LSTM predicted **223.53** and the last close was **222.16**. At the end of December, both methods missed the drop. Averaging the errors across all target dates gives a fuller picture.

| Steps ahead | Forecasts | LSTM MAE | Last close MAE | LSTM RMSE |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 53 | 1.418 | 1.547 | 1.685 |
| 3 | 51 | 3.083 | 3.415 | 3.890 |
| 7 | 47 | 5.602 | 6.531 | 6.762 |

Mean absolute error (MAE) is the average size of a miss, measured in price units. Root mean squared error (RMSE) gives larger misses more weight. The LSTM had lower MAE at all three horizons on this generated series. The generator deliberately gives price changes some persistence. These figures apply only to this example and say nothing about performance on real stocks or investment returns.

## Run from the terminal

Use Node.js 22 or 24 from this folder. No packages are required. These commands run the simulated example, both test files and the chart generator.

```sh
node forecast.js
node --test forecast.test.js prices.test.js
node chart.js
```

A file can include the most recent closing price. Alternatively, supply a date and a price after the file. The example date and price below are illustrative. The source file stays unchanged.

```sh
node forecast.js prices.csv
node forecast.js prices.csv --close 2026-12-22 150.25
```

For optional daily data, `node forecast.js --symbol IBM` uses the public Alpha Vantage demo when no key is set. For other supported symbols, set `ALPHAVANTAGE_API_KEY` in your local environment and run a command such as `node forecast.js --symbol RELIANCE.BSE`. Keep the key out of the source files and Git. Symbol requests send the symbol and key to Alpha Vantage. The CSV route runs offline.

The [daily price endpoint](https://www.alphavantage.co/documentation/#daily) returns recent unadjusted closes. Availability depends on the symbol, provider limits and your access. Check the last observation date before interpreting the results. A missing or failed request stops with an error. Splits and gaps can distort a series, and the model treats each observation as one step.

## How the comparison works

1. **Choose a method.** Train on roughly the first 60% of observations. For each horizon, compare the LSTM and the last known close on the next 20%. Choose the smaller validation MAE. Ties go to the last close.
2. **Test the decision.** Fit the LSTM on the first 80% and keep the choice fixed. Score both approaches on the remaining 20%. The rolling forecasts use actual closes only as they become available. The most recent target is never an input to its own prediction.
3. **Estimate the next values.** Fit a separate LSTM on all available prices, then display both its estimates and the selected method. Six LSTM units use 14 price changes. Training uses 16 epochs with scaling fitted only on the training portion for each stage.

The selection can be wrong. On the synthetic sample, the last close wins the seven-step validation comparison, while the LSTM has the lower seven-step error on the subsequent test period. The report shows both. The historical 80th percentile describes past absolute errors. It provides no guaranteed range for future prices.

The tests check date alignment, future data isolation, price edits, provider responses, reproducibility and numerical gradients.

[Back to the student task manager](../../README.md)
