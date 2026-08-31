// GET /api/leaderboard  排行榜
import { json } from './_shared.js';

export async function onRequest(context) {
  const { env, request } = context;
  if (request.method !== 'GET') return json({ error: '方法不允许' }, 405);

  const url = new URL(request.url);
  let limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 20));

  const { results } = await env.DB.prepare(`
    SELECT u.username,
           s.best_score,
           sc.max_tile AS best_tile,
           s.games,
           s.last_played
    FROM users u
    JOIN (
      SELECT user_id,
             MAX(score) AS best_score,
             COUNT(*) AS games,
             MAX(created_at) AS last_played
      FROM scores
      GROUP BY user_id
    ) s ON u.id = s.user_id
    JOIN scores sc ON sc.user_id = u.id AND sc.score = s.best_score
    LEFT JOIN scores sc2 ON sc2.user_id = u.id AND sc2.score = s.best_score AND sc2.id < sc.id
    WHERE sc2.id IS NULL
    ORDER BY s.best_score DESC, s.last_played ASC
    LIMIT ?
  `).bind(limit).all();

  const list = results.map((r, i) => ({
    rank: i + 1,
    username: r.username,
    best: r.best_score,
    tile: r.best_tile,
    games: r.games,
    lastPlayed: r.last_played
  }));

  return json({ ok: true, list, total: list.length });
}
