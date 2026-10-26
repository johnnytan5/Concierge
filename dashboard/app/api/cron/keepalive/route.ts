import { db } from '../../../../lib/voice/server';

/**
 * Daily Vercel cron (vercel.json): one tiny read so the free-tier Supabase
 * project never sits idle long enough to be paused (it was, once, and the
 * whole demo went dark). Hobby plans allow at most one run a day; that is
 * plenty, Supabase pauses after about a week without traffic.
 *
 * Vercel sends `Authorization: Bearer $CRON_SECRET` when that env var is set.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 });
  }
  const { count, error } = await db().from('robots').select('id', { count: 'exact', head: true });
  if (error) {
    console.error('[cron/keepalive]', error.message);
    return Response.json({ ok: false }, { status: 500 });
  }
  return Response.json({ ok: true, robots: count });
}
