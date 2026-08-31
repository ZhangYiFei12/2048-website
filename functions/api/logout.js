// POST /api/logout  登出
import { json, getToken } from './_shared.js';

export async function onRequest(context) {
  const { env, request } = context;
  if (request.method !== 'POST') return json({ error: '方法不允许' }, 405);

  const token = getToken(request);
  if (token) {
    await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
  }
  return json({ ok: true });
}
