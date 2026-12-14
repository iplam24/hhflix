import { handleWebApiRequest } from '../shared/apiCore.mjs';

const MAX_BODY_BYTES = 4096;

async function readNodeRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        req.destroy();
        reject(new Error('Payload too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      resolve(chunks.length > 0 ? Buffer.concat(chunks) : undefined);
    });
    req.on('error', reject);
  });
}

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

  const method = req.method || 'GET';
  let reqBody;
  if (method === 'POST') {
    try {
      reqBody = await readNodeRequestBody(req);
    } catch {
      res.statusCode = 413;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Payload Too Large' }));
      return;
    }
  }

  const webReq = new Request(fullUrl, {
    method,
    headers,
    ...(reqBody !== undefined ? { body: reqBody } : {}),
  });

  const ip =
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'local';

  const webRes = await handleWebApiRequest(webReq, ip);
  res.statusCode = webRes.status;
  const setCookies =
    typeof webRes.headers.getSetCookie === 'function' ? webRes.headers.getSetCookie() : [];
  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return;
    res.setHeader(key, value);
  });
  if (setCookies.length > 0) {
    res.setHeader('Set-Cookie', setCookies);
  } else {
    const fallbackCookie = webRes.headers.get('set-cookie');
    if (fallbackCookie) {
      res.setHeader('Set-Cookie', fallbackCookie);
    }
  }
  const body = Buffer.from(await webRes.arrayBuffer());
  res.end(body);
}
