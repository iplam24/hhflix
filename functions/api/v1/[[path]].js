import { handleWebApiRequest } from '../../../shared/apiCore.mjs';

export async function onRequest(context) {
  const ip = context.request.headers.get('cf-connecting-ip') || 'edge';
  return handleWebApiRequest(context.request, ip, context, context.env);
}
