exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Content-Type": "application/json",
    "Cache-Control": "public, max-age=30"
  };

  const raw = (event.queryStringParameters && event.queryStringParameters.symbols) || "";
  const symbols = raw.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 30);
  if (symbols.length === 0) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "Missing symbols parameter" }) };
  }

  const fetchOne = async (symbol) => {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=5m`;
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; AbhiLINK/1.0)" } });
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
        price: Number(price.toFixed(2)),
        change: Number(change.toFixed(2)),
        pct: Number(pct.toFixed(2))
      };
    } catch (_) {
      return null;
    }
  };

  const results = (await Promise.all(symbols.map(fetchOne))).filter(Boolean);
  return { statusCode: 200, headers, body: JSON.stringify({ updatedAt: new Date().toISOString(), quotes: results }) };
};
