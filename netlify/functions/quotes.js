// Netlify Serverless Function: Live India (NSE/BSE) & US (NYSE/NASDAQ) Quotes,
// Company Name Search, and 20-Year Historical Price Series
// Supports:
//   /.netlify/functions/quotes?symbols=RELIANCE.NS,RELIANCE.BO,AAPL,^NSEI,^BSESN
//   /.netlify/functions/quotes?q=Tata+Motors
//   /.netlify/functions/quotes?history=RELIANCE.NS&range=20y

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Content-Type": "application/json",
    "Cache-Control": "public, max-age=30"
  };

  const params = event.queryStringParameters || {};
  const historySym = (params.history || "").trim().toUpperCase();
  const historyRange = (params.range || "1y").trim().toLowerCase();
  const query = (params.q || "").trim();
  const rawSymbols = (params.symbols || "").trim();

  const getExchange = (sym) => {
    const s = (sym || "").toUpperCase();
    if (s.endsWith(".BO") || s === "^BSESN") return "BSE India";
    if (s.endsWith(".NS") || s === "^NSEI") return "NSE India";
    return "US Market";
  };

  // --- MODE 1: HISTORICAL CHART DATA (1D, 5D, 1W, 1M, 6M, 1Y, 5Y, 20Y, MAX) ---
  if (historySym) {
    const nowSec = Math.floor(Date.now() / 1000);
    const buildHistoryUrl = (sym, rng) => {
      const base = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}`;
      switch (rng) {
        case "1d":
          return `${base}?range=1d&interval=5m`;
        case "5d":
          return `${base}?range=5d&interval=15m`;
        case "1w": {
          const p1 = nowSec - 9 * 86400; // 9 calendar days covers full 1W even across weekends/holidays
          return `${base}?period1=${p1}&period2=${nowSec}&interval=30m`;
        }
        case "1m":
          return `${base}?range=1mo&interval=1d`;
        case "6m":
          return `${base}?range=6mo&interval=1d`;
        case "1y":
          return `${base}?range=1y&interval=1d`;
        case "5y":
          return `${base}?range=5y&interval=1wk`;
        case "20y": {
          const p1 = nowSec - Math.floor(20 * 365.25 * 86400);
          return `${base}?period1=${p1}&period2=${nowSec}&interval=1mo`;
        }
        case "max":
          return `${base}?range=max&interval=1mo`;
        default:
          return `${base}?range=1y&interval=1d`;
      }
    };

    const fetchSeries = async (url) => {
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; AbhiLINK/2.0)" }
      });
      if (!res.ok) return null;
      const json = await res.json();
      const result = json?.chart?.result?.[0];
      if (!result) return null;
      const timestamps = result.timestamp || [];
      const closes = result.indicators?.quote?.[0]?.close || [];
      const highs = result.indicators?.quote?.[0]?.high || [];
      const lows = result.indicators?.quote?.[0]?.low || [];
      const points = [];
      let periodHigh = -Infinity;
      let periodLow = Infinity;
      for (let i = 0; i < timestamps.length; i++) {
        const c = closes[i];
        if (typeof c === "number" && Number.isFinite(c)) {
          points.push({ t: timestamps[i] * 1000, p: Number(c.toFixed(2)) });
          const h = typeof highs[i] === "number" && Number.isFinite(highs[i]) ? highs[i] : c;
          const l = typeof lows[i] === "number" && Number.isFinite(lows[i]) ? lows[i] : c;
          if (h > periodHigh) periodHigh = h;
          if (l < periodLow) periodLow = l;
        }
      }
      if (points.length === 0) return null;
      const meta = result.meta || {};
      const open = points[0].p;
      const close = points[points.length - 1].p;
      const change = close - open;
      const pct = open > 0 ? (change / open) * 100 : 0;
      return {
        symbol: meta.symbol || historySym,
        name: meta.shortName || meta.longName || historySym,
        currency: meta.currency || (historySym.endsWith(".NS") || historySym.endsWith(".BO") ? "INR" : "USD"),
        exchange: getExchange(meta.symbol || historySym),
        range: historyRange,
        points,
        stats: {
          open: Number(open.toFixed(2)),
          close: Number(close.toFixed(2)),
          high: Number((Number.isFinite(periodHigh) ? periodHigh : close).toFixed(2)),
          low: Number((Number.isFinite(periodLow) ? periodLow : close).toFixed(2)),
          change: Number(change.toFixed(2)),
          pct: Number(pct.toFixed(2)),
          startTs: points[0].t,
          endTs: points[points.length - 1].t,
          count: points.length
        }
      };
    };

    try {
      let data = await fetchSeries(buildHistoryUrl(historySym, historyRange));
      // Fallback for 1d/1w on market holidays if sparse
      if ((!data || data.points.length < 2) && (historyRange === "1d" || historyRange === "1w")) {
        data = await fetchSeries(buildHistoryUrl(historySym, "5d"));
        if (data) data.range = historyRange;
      }
      if (!data) {
        return { statusCode: 404, headers, body: JSON.stringify({ error: "No historical data found" }) };
      }
      return {
        statusCode: 200,
        headers: { ...headers, "Cache-Control": "public, max-age=60" },
        body: JSON.stringify({ updatedAt: new Date().toISOString(), ...data })
      };
    } catch (err) {
      return { statusCode: 502, headers, body: JSON.stringify({ error: "Historical feed error" }) };
    }
  }

  // --- MODE 2 & 3: LIVE QUOTES & COMPANY-NAME SEARCH ---
  const fetchOne = async (symbol) => {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=5m`;
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; AbhiLINK/2.0)" }
      });
      if (!res.ok) return null;
      const json = await res.json();
      const meta = json?.chart?.result?.[0]?.meta;
      if (!meta || typeof meta.regularMarketPrice !== "number") return null;

      const price = Number(meta.regularMarketPrice);
      const prevClose = Number(meta.chartPreviousClose || meta.previousClose || price);
      const change = price - prevClose;
      const pct = prevClose > 0 ? (change / prevClose) * 100 : 0;
      const resolvedSym = meta.symbol || symbol;

      return {
        symbol: resolvedSym,
        name: meta.shortName || meta.longName || symbol,
        currency: meta.currency || (resolvedSym.endsWith(".NS") || resolvedSym.endsWith(".BO") ? "INR" : "USD"),
        exchange: getExchange(resolvedSym),
        price: Number(price.toFixed(2)),
        change: Number(change.toFixed(2)),
        pct: Number(pct.toFixed(2))
      };
    } catch (_) {
      return null;
    }
  };

  let symbols = [];

  if (query) {
    try {
      const searchUrl = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=10&newsCount=0`;
      const sRes = await fetch(searchUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; AbhiLINK/2.0)" }
      });
      if (sRes.ok) {
        const sJson = await sRes.json();
        const matches = (sJson.quotes || []).filter((item) => {
          if (!item || !item.symbol) return false;
          const qType = (item.quoteType || "").toUpperCase();
          if (!["EQUITY", "ETF", "INDEX"].includes(qType)) return false;
          const sym = item.symbol.toUpperCase();
          const exch = (item.exchange || "").toUpperCase();
          return sym.endsWith(".NS") || sym.endsWith(".BO") || ["NMS", "NYQ", "NGM", "ASE", "PCX", "BTS", "NSI", "BSE"].includes(exch);
        });
        symbols = matches.map((m) => m.symbol).slice(0, 8);
      }
      if (symbols.length === 0) {
        const clean = query.toUpperCase().replace(/\s+/g, "");
        symbols = clean.includes(".") ? [clean] : [clean, `${clean}.NS`, `${clean}.BO`];
      }
    } catch (_) {
      const clean = query.toUpperCase().replace(/\s+/g, "");
      symbols = clean.includes(".") ? [clean] : [clean, `${clean}.NS`, `${clean}.BO`];
    }
  } else if (rawSymbols) {
    symbols = rawSymbols.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 35);
  } else {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "Provide symbols, q, or history parameter" }) };
  }

  const results = (await Promise.all(symbols.map(fetchOne))).filter(Boolean);
  return {
    statusCode: 200,
    headers,
    body: JSON.stringify({ updatedAt: new Date().toISOString(), quotes: results })
  };
};
