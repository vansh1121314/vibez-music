import { handleMusicApi } from '../server/saavn.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const params = new URLSearchParams(req.query || {});
  try {
    if (params.get('action') === 'stream') {
      const target = params.get('url');
      if (!target || !target.includes('saavncdn.com')) return res.status(400).send('Invalid URL');
      const fetchHeaders = req.headers.range ? { Range: req.headers.range } : {};
      const upstream = await fetch(target, { headers: fetchHeaders });
      res.status(upstream.status);
      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }
      return res.send(Buffer.from(await upstream.arrayBuffer()));
    }
    return res.status(200).json(await handleMusicApi(params));
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
