// POST /api/score  提交分数
import { json, getToken, getUserByToken } from './_shared.js';

export async function onRequest(context) {
  const { env, request } = context;
  if (request.method !== 'POST') return json({ error: '方法不允许' }, 405);

  const token = getToken(request);
  const user = await getUserByToken(env, token);
  if (!user) return json({ error: '请先登录', needLogin: true }, 401);

  let body;
  try { body = await request.json(); } catch (e) { return json({ error: '请求格式错误' }, 400); }

  const score = Math.max(0, Math.min(9999999, Number(body.score) || 0));
  const maxTile = Math.max(0, Number(body.max_tile) || 0);
  const mode = body.mode === 'battle' ? 'battle' : 'solo';

  await env.DB.prepare(
    'INSERT INTO scores (user_id, score, max_tile, mode) VALUES (?, ?, ?, ?)'
  ).bind(user.id, score, maxTile, mode).run();

  // 该用户个人最高分
  const bestRow = await env.DB.prepare(
    'SELECT MAX(score) AS best FROM scores WHERE user_id = ?'
  ).bind(user.id).first();
  const best = bestRow?.best || 0;

  // 当前排名（按单用户最高分排序）
  const rankRow = await env.DB.prepare(`
    SELECT COUNT(*) + 1 AS rank
    FROM (SELECT user_id, MAX(score) AS best FROM scores GROUP BY user_id)
    WHERE best > ?
  `).bind(best).first();
  const rank = rankRow?.rank || 0;

  return json({ ok: true, best, rank });
}