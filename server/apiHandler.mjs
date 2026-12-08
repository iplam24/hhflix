import { handleWebApiRequest } from '../shared/apiCore.mjs';

/**
 * Node HTTP adapter around the Web-Standard shared API core.
 */
export async function handleApiRequest(req, res) {
  const host = req.headers.host || 'localhost';
  const fullUrl = `http://${host}${req.url || '/'}`;

  const headers = new Headers();
  for (const [key, val] of Object.entries(req.headers)) {
    if (Array.isArray(val)) {
      val.forEach((v) => headers.append(key, v));
    } else if (typeof val === 'string') {
      headers.set(key, val);
    }
  }

  const webReq = new Request(fullUrl, {
    method: req.method || 'GET',
    headers,
  });

  const ip =
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'local';

  const webRes = await handleWebApiRequest(webReq, ip);
  res.statusCode = webRes.status;
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
  const body = Buffer.from(await webRes.arrayBuffer());
  res.end(body);
}
