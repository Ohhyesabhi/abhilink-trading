exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Content-Type": "application/json",
    "Cache-Control": "public, max-age=30"
  };

  const params = event.queryStringParameters || {};
  const query = (params.q || "").trim();
  const rawSymbols = (params.symbols || "").trim();

  const fetchOne = async (symbol) => {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=5m`;
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; AbhiLINK/1.0)" }
      });
      if (!res.ok) return null;
      const json = await res.json();
      const meta = json?.chart?.result?.[0]?.meta;
      if (!meta || typeof meta.regularMarketPrice !== "number") return null;

      const price = Number(meta.regularMarketPrice);
      const prevClose = Number(meta.chartPreviousClose || meta.previousClose || price);
      const change = price - prevClose;
      const pct = prevClose > 0 ? (change / prevClose) * 100 : 0;

      return {
        symbol: meta.symbol || symbol,
        name: meta.shortName || meta.longName || symbol,
        currency: meta.currency || (symbol.endsWith(".NS") || symbol.endsWith(".BO") ? "INR" : "USD"),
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
        headers: { "User-Agent": "Mozilla/5.0 (compatible; AbhiLINK/1.0)" }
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
        symbols = matches.map((m) => m.symbol).slice(0, 6);
      }
      if (symbols.length === 0) {
        const clean = query.toUpperCase().replace(/\s+/g, "");
        symbols = clean.includes(".") ? [clean] : [clean, `${clean}.NS`];
      }
    } catch (_) {
      const clean = query.toUpperCase().replace(/\s+/g, "");
      symbols = clean.includes(".") ? [clean] : [clean, `${clean}.NS`];
    }
  } else if (rawSymbols) {
    symbols = rawSymbols.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 30);
  } else {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "Provide symbols or q parameter" }) };
  }

  const results = (await Promise.all(symbols.map(fetchOne))).filter(Boolean);
  return {
    statusCode: 200,
    headers,
    body: JSON.stringify({ updatedAt: new Date().toISOString(), quotes: results })
  };
};
