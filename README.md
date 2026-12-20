# AbhiLINK — Live India (NSE/BSE) & US (NYSE/NASDAQ) Deployment Guide

## Files Included
- `index.html` — Full AbhiLINK web app (Neural Hub, India & US Markets, Execution Router, Lifecycle & Recon, Financing, Quant Alpha)
- `netlify/functions/quotes.js` — Serverless function that fetches real public quotes & daily % change for any Indian (`.NS` / `.BO`) or US ticker without CORS issues
- `netlify.toml` — Netlify build & functions configuration

## How to Go Live with Real India & US Stock Prices (Free on Netlify)
1. Create a new GitHub repository (e.g., `abhilink-trading`) and upload all files from this folder (keeping `netlify/functions/quotes.js` and `netlify.toml` in place).
2. In Netlify, open your **abhilink-trading** site -> **Site configuration** -> **Build & deploy** -> **Link repository** and select your GitHub repo.
3. Netlify automatically deploys both `index.html` and `/.netlify/functions/quotes`.
4. Open `https://abhilink-trading.netlify.app`, click the **India & US** tab, and you'll see real live/delayed prices, daily change, and daily % change—plus on-demand lookup for any NSE (`.NS`) or US stock!
