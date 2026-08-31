// 共享工具：JSON 响应 / 密码哈希 / Token 生成
export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }
  });
}

function bufToHex(buf) {
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// PBKDF2 密码哈希 -> "迭代次数$盐hex$哈希hex"
export async function hashPassword(password, saltHex = null) {
  const iterations = 100000;
  const salt = saltHex
    ? Uint8Array.from(saltHex.match(/.{2}/g).map(h => parseInt(h, 16)))
    : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial, 256
  );
  return `${iterations}$${bufToHex(salt)}$${bufToHex(bits)}`;
}

export async function verifyPassword(password, stored) {
  try {
    const [iterStr, salt, hash] = stored.split('$');
    const computed = await hashPassword(password, salt);
    const [ci, , ch] = computed.split('$');
    return ci === iterStr && ch === hash;
  } catch (e) {
    return false;
  }
}

// 随机 Token
export function genToken() {
  return bufToHex(crypto.getRandomValues(new Uint8Array(32)));
}

// 从请求头取 Bearer token
export function getToken(req) {
  const auth = req.headers.get('Authorization') || '';
  return auth.startsWith('Bearer ') ? auth.slice(7) : null;
}

// 校验 token -> 返回 user 行或 null
export async function getUserByToken(env, token) {
  if (!token) return null;
  const row = await env.DB.prepare(
    'SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?'
  ).bind(token).first();
  return row || null;
}

// 基础用户名校验
export function validateUsername(name) {
  if (!name || name.length < 3 || name.length > 20) return '用户名需 3-20 个字符';
  if (!/^[A-Za-z0-9_\u4e00-\u9fa5]+$/.test(name)) return '用户名仅支持字母、数字、下划线、中文';
  return null;
}

export function validatePassword(pw) {
  if (!pw || pw.length < 6) return '密码至少 6 位';
  if (pw.length > 72) return '密码过长';
  return null;
}
