# Stock Price Prediction using LSTM

I handled the end-to-end implementation of a stock forecasting project with my college team, from preparing the price series and training the LSTM to presenting forecasts in Streamlit. The original app requires a login.

This folder contains a separate, runnable example of the evaluation step. It uses simulated prices so anyone can reproduce the comparison without an account or access to the team’s data.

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

## Reproduce the comparison

Run these commands in this directory with Node.js 22 or 24. No package installation or API key is needed.

```sh
node forecast.js
node --test forecast.test.js
node chart.js
```

The last command redraws the chart. To evaluate a local series instead, run `node forecast.js path/to/prices.csv`. Use the header `date,value` followed by 80–1,200 ascending rows, such as `2025-01-02,191.23`. The file stays on your computer. Each step is one observation, so gaps between dates are treated as equal steps.

## How the model is evaluated

- The first 208 of 261 simulated observations form the training period. Only training data determine the scaling of price changes.
- Six LSTM units read the last 14 changes. The network trains for 16 epochs and predicts the next change. For longer horizons, each predicted change is fed back into the next step.
- The trained weights stay fixed while the forecast origin moves forward one observation at a time. The next forecast can use the actual price that just became available.
- The [test suite](forecast.test.js) checks date alignment, reproducibility and numerical gradients. One test changes future observations and verifies that earlier predictions stay identical.

[Back to the student task manager](../../README.md)
