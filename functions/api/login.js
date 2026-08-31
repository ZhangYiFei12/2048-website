// POST /api/login  登录
import {
  json, verifyPassword, genToken, validateUsername, validatePassword
} from './_shared.js';

export async function onRequest(context) {
  const { env, request } = context;
  if (request.method !== 'POST') return json({ error: '方法不允许' }, 405);

  let body;
  try { body = await request.json(); } catch (e) { return json({ error: '请求格式错误' }, 400); }

  const username = String(body.username || '').trim();
  const password = String(body.password || '');

  if (validateUsername(username) || validatePassword(password)) {
    return json({ error: '用户名或密码格式不正确' }, 400);
  }

  const user = await env.DB.prepare('SELECT id, username, pass_hash FROM users WHERE username = ?')
    .bind(username).first();
  if (!user) return json({ error: '用户名或密码错误' }, 401);

  const ok = await verifyPassword(password, user.pass_hash);
  if (!ok) return json({ error: '用户名或密码错误' }, 401);

  const token = genToken();
  await env.DB.prepare('INSERT INTO sessions (token, user_id) VALUES (?, ?)')
    .bind(token, user.id).run();

  return json({ ok: true, token, username: user.username });
}
