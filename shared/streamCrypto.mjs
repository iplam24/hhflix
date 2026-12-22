const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const DEFAULT_STREAM_SECRET = 'xp_s_9c4e7a1f82b0d53e6a1c4f9b2d7e8034';
export const STREAM_TOKEN_TTL_MS = 6 * 60 * 60 * 1000;

const hmacKeyCache = new Map();

function hashStr32(input, seed = 0x811c9dc5) {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function deriveKeyStream(seedBytes, secret, length) {
  let saltHex = '';
  for (let i = 0; i < seedBytes.length; i += 1) {
    saltHex += seedBytes[i].toString(16).padStart(2, '0');
  }
  const seedStr = `${saltHex}:${secret}`;
  let s0 = hashStr32(seedStr, 0x811c9dc5) || 1;
  let s1 = hashStr32(seedStr, 0x9e3779b1) || 2;
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) {
    s0 ^= s0 << 13;
    s0 ^= s0 >>> 17;
    s0 ^= s0 << 5;
    s1 = (Math.imul(s1, 1664525) + 1013904223) >>> 0;
    out[i] = ((s0 ^ s1) >>> ((i & 3) * 8)) & 0xff;
  }
  return out;
}

function bytesToBase64Url(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url) {
  const padded = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
  if (!padded || !/^[A-Za-z0-9+/]+={0,2}$/.test(padded)) {
    return null;
  }
  const mod = padded.length % 4;
  const b64 = mod ? padded + '='.repeat(4 - mod) : padded;
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function getHmacKey(secret) {
  const keyStr = String(secret || DEFAULT_STREAM_SECRET);
  const cached = hmacKeyCache.get(keyStr);
  if (cached) return cached;
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(keyStr),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
  if (hmacKeyCache.size >= 8) {
    hmacKeyCache.clear();
  }
  hmacKeyCache.set(keyStr, key);
  return key;
}

function timingSafeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function signStreamToken(
  payloadObj,
  secret = DEFAULT_STREAM_SECRET,
  ttlMs = STREAM_TOKEN_TTL_MS
) {
  const keyStr = String(secret || DEFAULT_STREAM_SECRET);
  const payload = {
    ...payloadObj,
    exp: Date.now() + ttlMs,
  };
  const plainBytes = textEncoder.encode(JSON.stringify(payload));
  const salt = new Uint8Array(4);
  crypto.getRandomValues(salt);

  const keyStream = deriveKeyStream(salt, keyStr, plainBytes.length);
  const xored = new Uint8Array(plainBytes.length);
  for (let i = 0; i < plainBytes.length; i += 1) {
    xored[i] = plainBytes[i] ^ keyStream[i];
  }

  const macInput = new Uint8Array(salt.length + xored.length);
  macInput.set(salt, 0);
  macInput.set(xored, salt.length);

  const hmacKey = await getHmacKey(keyStr);
  const sigBuf = await crypto.subtle.sign('HMAC', hmacKey, macInput);
  const mac = new Uint8Array(sigBuf).subarray(0, 16);

  const out = new Uint8Array(4 + 16 + xored.length);
  out.set(salt, 0);
  out.set(mac, 4);
  out.set(xored, 20);
  return bytesToBase64Url(out);
}

export async function verifyStreamToken(token, secret = DEFAULT_STREAM_SECRET) {
  const keyStr = String(secret || DEFAULT_STREAM_SECRET);
  const raw = base64UrlToBytes(token);
  if (!raw || raw.length < 22) return null;

  const salt = raw.subarray(0, 4);
  const mac = raw.subarray(4, 20);
  const xored = raw.subarray(20);

  const macInput = new Uint8Array(salt.length + xored.length);
  macInput.set(salt, 0);
  macInput.set(xored, salt.length);

  try {
    const hmacKey = await getHmacKey(keyStr);
    const sigBuf = await crypto.subtle.sign('HMAC', hmacKey, macInput);
    const expected = new Uint8Array(sigBuf).subarray(0, 16);
    if (!timingSafeEqual(mac, expected)) {
      return null;
    }
  } catch {
    return null;
  }

  const keyStream = deriveKeyStream(salt, keyStr, xored.length);
  const plainBytes = new Uint8Array(xored.length);
  for (let i = 0; i < xored.length; i += 1) {
    plainBytes[i] = xored[i] ^ keyStream[i];
  }

  try {
    const parsed = JSON.parse(textDecoder.decode(plainBytes));
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isSafeUpstreamUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return false;
  }

  // Block IPv6 loopback / unique local / link-local / IPv4-mapped loopback
  if (host.includes(':')) {
    if (
      host === '::1' ||
      host === '::' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80') ||
      host.startsWith('::ffff:127.') ||
      host.startsWith('::ffff:10.') ||
      host.startsWith('::ffff:192.168.') ||
      host.startsWith('::ffff:169.254.')
    ) {
      return false;
    }
    return true;
  }

  // Block private / loopback / link-local IPv4
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
  }

  return true;
}

function isLikelyPlaylistUrl(resolvedUrl) {
  try {
    const pathname = new URL(resolvedUrl).pathname.toLowerCase();
    return pathname.endsWith('.m3u8') || pathname.endsWith('.m3u');
  } catch {
    return /\.m3u8?(\?|$)/i.test(resolvedUrl);
  }
}

export async function rewriteHlsManifest(
  manifestText,
  baseUrl,
  referer = '',
  secret = DEFAULT_STREAM_SECRET
) {
  const lines = String(manifestText || '').split(/\r?\n/);
  const out = new Array(lines.length);
  let nextIsVariant = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      out[i] = line;
      continue;
    }

    if (trimmed.startsWith('#')) {
      if (trimmed.startsWith('#EXT-X-STREAM-INF')) {
        nextIsVariant = true;
      }

      if (trimmed.includes('URI="')) {
        const matches = [...trimmed.matchAll(/URI="([^"]+)"/g)];
        let rewritten = line;
        for (const match of matches) {
          const origUri = match[1];
          if (!origUri) continue;
          let resolved;
          try {
            resolved = new URL(origUri, baseUrl).toString();
          } catch {
            continue;
          }
          if (!isSafeUpstreamUrl(resolved)) continue;
          const isPlaylist =
            trimmed.startsWith('#EXT-X-I-FRAME-STREAM-INF') || isLikelyPlaylistUrl(resolved);
          const token = await signStreamToken(
            {
              k: isPlaylist ? 'm3u8' : 'key',
              u: resolved,
              ...(referer ? { r: referer } : {}),
            },
            secret
          );
          const proxyPath = isPlaylist
            ? `/api/v1/stream/p.m3u8?t=${token}`
            : `/api/v1/stream/k.bin?t=${token}`;
          rewritten = rewritten.replace(`URI="${origUri}"`, `URI="${proxyPath}"`);
        }
        out[i] = rewritten;
      } else {
        out[i] = line;
      }
      continue;
    }

    // Non-comment URI line (segment or variant playlist)
    let resolved;
    try {
      resolved = new URL(trimmed, baseUrl).toString();
    } catch {
      out[i] = line;
      nextIsVariant = false;
      continue;
    }

    if (!isSafeUpstreamUrl(resolved)) {
      out[i] = '';
      nextIsVariant = false;
      continue;
    }

    const isPlaylist = nextIsVariant || isLikelyPlaylistUrl(resolved);
    nextIsVariant = false;

    const token = await signStreamToken(
      {
        k: isPlaylist ? 'm3u8' : 'seg',
        u: resolved,
        ...(referer ? { r: referer } : {}),
      },
      secret
    );
    out[i] = isPlaylist
      ? `/api/v1/stream/p.m3u8?t=${token}`
      : `/api/v1/stream/s.ts?t=${token}`;
  }

  return out.join('\n');
}

function xorEncodeToBase64(text) {
  const bytes = textEncoder.encode(String(text || ''));
  const key = new Uint8Array(8);
  crypto.getRandomValues(key);
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) {
    out[i] = bytes[i] ^ key[i % key.length];
  }
  const toB64 = (arr) => {
    let bin = '';
    for (let i = 0; i < arr.length; i += 1) bin += String.fromCharCode(arr[i]);
    return btoa(bin);
  };
  return { k: toB64(key), d: toB64(out) };
}

export function buildFrameWrapperHtml(targetUrl) {
  const { k, d } = xorEncodeToBase64(targetUrl);
  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<style>html,body{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden}</style>
</head>
<body>
<script>
(function(){var s=document.currentScript,b=function(v){var r=atob(v),u=new Uint8Array(r.length);for(var i=0;i<r.length;i++)u[i]=r.charCodeAt(i);return u;},k=b(${JSON.stringify(k)}),d=b(${JSON.stringify(d)}),o=new Uint8Array(d.length);for(var i=0;i<d.length;i++)o[i]=d[i]^k[i%k.length];var u=new TextDecoder().decode(o),f=document.createElement('iframe');f.setAttribute('allowfullscreen','');f.setAttribute('allow','autoplay; fullscreen; picture-in-picture; encrypted-media');f.setAttribute('referrerpolicy','no-referrer');f.style.cssText='border:0;width:100vw;height:100vh;display:block;background:#000';f.src=u;document.body.appendChild(f);if(s&&s.parentNode)s.parentNode.removeChild(s);})();
</script>
</body>
</html>`;
}

export function buildHlsFrameHtml(proxyM3u8Url) {
  const { k, d } = xorEncodeToBase64(proxyM3u8Url);
  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<style>html,body{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden}video{width:100vw;height:100vh;display:block;background:#000}</style>
</head>
<body>
<video id="v" controls autoplay playsinline></video>
<script>
(function(){var s=document.currentScript,b=function(v){var r=atob(v),u=new Uint8Array(r.length);for(var i=0;i<r.length;i++)u[i]=r.charCodeAt(i);return u;},k=b(${JSON.stringify(k)}),d=b(${JSON.stringify(d)}),o=new Uint8Array(d.length);for(var i=0;i<d.length;i++)o[i]=d[i]^k[i%k.length];var u=new TextDecoder().decode(o),v=document.getElementById('v');if(v.canPlayType('application/vnd.apple.mpegurl')){v.src=u;}else{var sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/hls.js@1.5.18/dist/hls.min.js';sc.onload=function(){if(window.Hls&&window.Hls.isSupported()){var h=new window.Hls();h.loadSource(u);h.attachMedia(v);}};document.head.appendChild(sc);}if(s&&s.parentNode)s.parentNode.removeChild(s);})();
</script>
</body>
</html>`;
}

export const SF_EMBED_HOSTS = new Set(['streamfree.vip', 'streamfreevip.vip']);

export function isSfProxyHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (!host) return false;
  if (SF_EMBED_HOSTS.has(host)) return true;
  return host.includes('donghuavip') || host.includes('tiktokcdn');
}

const SF_PROXY_PREFIX = '/api/v1/sf/';

const SF_EMBED_SHIM = `<script>
(function(){
  var PREFIX = ${JSON.stringify(SF_PROXY_PREFIX)};
  var HOSTS = ['streamfree.vip', 'streamfreevip.vip'];
  var LOCAL_PREFIXES = ['/public/', '/hls/', '/heatmap', '/reportaproblem', '/devtool'];
  function isProxyHost(host){
    if (HOSTS.indexOf(host) !== -1) return true;
    return host.indexOf('donghuavip') !== -1 || host.indexOf('tiktokcdn') !== -1;
  }
  function toProxy(abs, useRealHost){
    var host = useRealHost ? abs.hostname.toLowerCase() : (window.__SF_HOST__ || 'streamfree.vip').toLowerCase();
    return PREFIX + host + '/' + abs.pathname.replace(/^\\/+/, '') + abs.search;
  }
  window.__sfMapUrl = function(u){
    try {
      var abs = new URL(String(u), location.href);
      if (isProxyHost(abs.hostname.toLowerCase())) return toProxy(abs, true);
      if (abs.origin === location.origin && LOCAL_PREFIXES.some(function(p){ return abs.pathname === p || abs.pathname.indexOf(p) === 0; })) {
        return toProxy(abs, false);
      }
    } catch(e){}
    return u;
  };
  var mapUrl = window.__sfMapUrl;
  var ofetch = window.fetch;
  window.fetch = function(input, init){
    try {
      if (typeof input === 'string' || (typeof URL !== 'undefined' && input instanceof URL)) {
        return ofetch.call(this, mapUrl(input), init);
      }
      if (typeof Request !== 'undefined' && input instanceof Request) {
        var mapped = mapUrl(input.url);
        if (mapped !== input.url) return ofetch.call(this, new Request(mapped, input), init);
      }
    } catch(e){}
    return ofetch.apply(this, arguments);
  };
  var xopen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url){
    try { arguments[1] = mapUrl(url); } catch(e){}
    return xopen.apply(this, arguments);
  };
})();
</script>`;

const SF_APP_WRAP_HEAD = `(function(){
  var __realGlobal = window;
  var __host = (window.__SF_HOST__ || 'streamfree.vip').toLowerCase();
  var __path = window.__SF_PATH__ || '/embed/v/x';
  var __origin = 'https://' + __host;
  var __loc = {
    hostname: __host, host: __host, origin: __origin,
    protocol: 'https:', pathname: __path, href: __origin + __path,
    search: '', hash: '',
    replace: function(u){ try { location.replace(u); } catch(e){} },
    reload: function(){ try { location.reload(); } catch(e){} },
    assign: function(u){ try { location.assign(u); } catch(e){} },
    toString: function(){ return __origin + __path; }
  };
  var __wrapCache = new WeakMap();
  function __wrapFn(fn, thisTarget){
    if (typeof fn !== 'function') return fn;
    var hit = __wrapCache.get(fn);
    if (hit) return hit;
    var w = new Proxy(fn, {
      apply: function(target, thisArg, args){ return Reflect.apply(target, thisTarget, args); },
      construct: function(target, args, newTarget){ return Reflect.construct(target, args, newTarget === w ? target : newTarget); }
    });
    __wrapCache.set(fn, w);
    return w;
  }
  var __proxy;
  var __docProxy;
  __proxy = new Proxy(__realGlobal, {
    get: function(t, p){
      if (p === 'location') return __loc;
      if (p === 'window' || p === 'self' || p === 'globalThis' || p === 'frames' || p === 'parent') return __proxy;
      if (p === 'document') return __docProxy;
      var d = Object.getOwnPropertyDescriptor(t, p);
      if (d && d.configurable === false && 'value' in d && d.writable === false) return d.value;
      var v = t[p];
      if (typeof v === 'function') return __wrapFn(v, t);
      return v;
    },
    set: function(t, p, v){ t[p] = v; return true; },
    has: function(t, p){ return p in t; }
  });
  __docProxy = new Proxy(__realGlobal.document, {
    get: function(t, p){
      if (p === 'defaultView') return __proxy;
      var d = Object.getOwnPropertyDescriptor(t, p);
      if (d && d.configurable === false && 'value' in d && d.writable === false) return d.value;
      var v = t[p];
      if (typeof v === 'function') return __wrapFn(v, t);
      return v;
    },
    set: function(t, p, v){ t[p] = v; return true; },
    has: function(t, p){ return p in t; }
  });
  var __OrigFunction = __realGlobal.Function;
  var __functionProxy = new Proxy(__OrigFunction, {
    construct: function(target, args){
      if (args && args.length === 1 && typeof args[0] === 'string' && args[0].indexOf('location.hostname') !== -1) {
        return function(){ return __host; };
      }
      return Reflect.construct(target, args);
    },
    apply: function(target, thisArg, args){
      if (args && args.length === 1 && typeof args[0] === 'string' && args[0].indexOf('location.hostname') !== -1) {
        return function(){ return __host; };
      }
      return Reflect.apply(target, thisArg, args);
    }
  });
  (function(window, globalThis, document, Function){
`;
const SF_APP_WRAP_TAIL = `
  })(__proxy, __proxy, __docProxy, __functionProxy);
})();`;

const SF_UI_SHIM = `<style>
.jw-title,.jw-logo,.jw-skip,.jw-nextup-container{display:none!important}
.jwplayer{background:#000!important}
</style>
<script>
(function(){
  var realJw = null;
  var jwCache = new WeakMap();
  var plCache = new WeakMap();
  function wrapPlayer(player){
    if (!player || typeof player !== 'object') return player;
    var hit = plCache.get(player);
    if (hit) return hit;
    try {
      var p = new Proxy(player, {
        get: function(t, k){
          if (k === 'setup') {
            return function(cfg){
              var c = {};
              for (var key in cfg) c[key] = cfg[key];
              c.hideControls = false;
              c.controls = true;
              c.autostart = true;
              return t.setup(c);
            };
          }
          var v = t[k];
          if (typeof v === 'function') { try { return v.bind(t); } catch(e){ return v; } }
          return v;
        },
        set: function(t, k, v){ t[k] = v; return true; }
      });
      plCache.set(player, p);
      return p;
    } catch(e) { return player; }
  }
  function wrapJw(jw){
    if (typeof jw !== 'function') return jw;
    var hit = jwCache.get(jw);
    if (hit) return hit;
    try {
      var w = new Proxy(jw, {
        apply: function(t, thisArg, args){
          return wrapPlayer(Reflect.apply(t, thisArg, args));
        },
        get: function(t, k){ return t[k]; },
        set: function(t, k, v){ t[k] = v; return true; }
      });
      jwCache.set(jw, w);
      return w;
    } catch(e) { return jw; }
  }
  try {
    var desc = Object.getOwnPropertyDescriptor(window, 'jwplayer');
    if (!desc || desc.configurable) {
      Object.defineProperty(window, 'jwplayer', {
        configurable: true,
        enumerable: true,
        get: function(){ return realJw ? wrapJw(realJw) : realJw; },
        set: function(v){ realJw = v; }
      });
    }
  } catch(e) {}
})();
</script>`;
const SF_FALLBACK_SHIM = `<script>
(function(){
  var fb = window.__SF_FALLBACK__ || '';
  if (!fb) return;
  var done = false;
  function go(){
    if (done) return;
    done = true;
    try { location.replace(fb); } catch(e) { try { window.location.href = fb; } catch(e2){} }
  }
  window.addEventListener('error', function(ev){
    try {
      var msg = String((ev && ev.message) || '');
      if (/PNG segment|Authentication failed|License key|Segment URL|Missing or incomplete/i.test(msg)) setTimeout(go, 150);
    } catch(e){}
  }, true);
  window.addEventListener('unhandledrejection', function(ev){
    try {
      var msg = String((ev && ev.reason && ev.reason.message) || ev.reason || '');
      if (/PNG segment|Authentication failed|License key|Segment URL|Missing or incomplete/i.test(msg)) setTimeout(go, 150);
    } catch(e){}
  });
  setInterval(function(){
    try {
      var el = document.getElementById('hrm-player');
      if (el && el.dataset && el.dataset.state === 'error') go();
    } catch(e){}
  }, 500);
})();
</script>`;

export function buildSfEmbedHtml(rawHtml, { host, path, fallbackUrl = '' }) {
  const safeHost = SF_EMBED_HOSTS.has(String(host || '').toLowerCase())
    ? String(host).toLowerCase()
    : 'streamfree.vip';
  const safePath = typeof path === 'string' && path.startsWith('/') ? path : '/embed/v/x';
  const safeFallback = typeof fallbackUrl === 'string' && fallbackUrl.startsWith('/api/v1/frame?t=') ? fallbackUrl : '';
  let html = String(rawHtml || '');
  const boot = `<script>window.__REMOTE_DEBUG_ENABLED__=true;window.__SF_HOST__=${JSON.stringify(safeHost)};window.__SF_PATH__=${JSON.stringify(safePath)};window.__SF_FALLBACK__=${JSON.stringify(safeFallback)};</script>`;
  const inject = boot + SF_EMBED_SHIM + SF_UI_SHIM + SF_FALLBACK_SHIM;
  html = html.replace(/<head[^>]*>/i, (m) => m + inject);
  html = html.replace(
    /(src|href)="(\/public\/[^"]+)"/g,
    (m, attr, p) => {
      const suffix = /^\/public\/static\/app\.[0-9a-f]+\.js$/i.test(p) ? '?w=3' : '';
      return `${attr}="${SF_PROXY_PREFIX}${safeHost}${p}${suffix}"`;
    }
  );
  return html;
}

export function wrapSfAppBundle(jsText) {
  return SF_APP_WRAP_HEAD + String(jsText || '') + SF_APP_WRAP_TAIL;
}
