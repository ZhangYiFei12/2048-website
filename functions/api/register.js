// POST /api/register  注册
import {
  json, hashPassword, genToken, validateUsername, validatePassword
} from './_shared.js';

export async function onRequest(context) {
  const { env, request } = context;
  if (request.method !== 'POST') return json({ error: '方法不允许' }, 405);

  let body;
  try { body = await request.json(); } catch (e) { return json({ error: '请求格式错误' }, 400); }

  const username = String(body.username || '').trim();
  const password = String(body.password || '');

  const nameErr = validateUsername(username);
  if (nameErr) return json({ error: nameErr }, 400);
  const pwErr = validatePassword(password);
  if (pwErr) return json({ error: pwErr }, 400);

  const exist = await env.DB.prepare('SELECT id FROM users WHERE username = ?')
    .bind(username).first();
  if (exist) return json({ error: '该用户名已被注册' }, 409);

  const passHash = await hashPassword(password);
  const info = await env.DB.prepare(
    'INSERT INTO users (username, pass_hash) VALUES (?, ?)'
  ).bind(username, passHash).run();

  const token = genToken();
  await env.DB.prepare(
    'INSERT INTO sessions (token, user_id) VALUES (?, ?)'
  ).bind(token, info.meta.last_row_id).run();

  return json({ ok: true, token, username }, 201);
}
