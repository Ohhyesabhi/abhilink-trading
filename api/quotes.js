const netlifyQuotes = require('../netlify/functions/quotes.js');

module.exports = async (req, res) => {
  try {
    const result = await netlifyQuotes.handler({
      queryStringParameters: req.query || {}
    });
    const headers = result.headers || {};
    for (const [k, v] of Object.entries(headers)) {
      res.setHeader(k, v);
    }
    res.status(result.statusCode || 200).send(result.body || '');
  } catch (err) {
    res.status(500).json({ error: 'Quotes proxy failed', detail: String(err && err.message || err) });
  }
};
