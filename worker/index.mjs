import { handleWebApiRequest } from '../shared/apiCore.mjs';

export { WatchTrackerDO } from './watchTrackerDO.mjs';
export { CatalogDO } from './catalogDO.mjs';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/v1')) {
      const ip = request.headers.get('cf-connecting-ip') || 'edge';
      return handleWebApiRequest(request, ip, ctx, env);
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(controller, env, ctx) {
    if (!env?.MOVIE_CATALOG) return;
    const catalog =
      typeof env.MOVIE_CATALOG.getByName === 'function'
        ? env.MOVIE_CATALOG.getByName('global-catalog')
        : env.MOVIE_CATALOG.get(env.MOVIE_CATALOG.idFromName('global-catalog'));
    // 0 19 * * * UTC = 02:00 AM Vietnam time (UTC+7)
    const mode = controller.cron === '0 19 * * *' ? 'nightly' : 'incremental';
    ctx.waitUntil(catalog.startSyncJob({ mode }));
  },
};
