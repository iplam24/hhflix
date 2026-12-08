import { handleWebApiRequest } from '../shared/apiCore.mjs';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/v1')) {
      const ip = request.headers.get('cf-connecting-ip') || 'edge';
      return handleWebApiRequest(request, ip, ctx);
    }
    return env.ASSETS.fetch(request);
  },
};
