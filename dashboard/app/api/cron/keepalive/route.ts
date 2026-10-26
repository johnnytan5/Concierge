import { db } from '../../../../lib/voice/server';

/**
 * Daily Vercel cron (vercel.json): keeps the free-tier Supabase project from
 * being paused for inactivity (it was, once, and the whole demo went dark).
 * Hobby plans allow at most one run a day; Supabase pauses after about a week.
 *
 * It runs a handful of real, read-only queries across the schema, including
 * foreign-key joins, so the activity looks like the app's own and doubles as
 * a daily health check: a failing query shows up as a 500 in the cron log.
 *
 * Vercel sends `Authorization: Bearer $CRON_SECRET` when that env var is set.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 });
  }
  const d = db();
  const queries = {
    // fleet, with each robot's deliveries (robots <- deliveries.robot_id)
    fleet: d.from('robots').select('id, phase, deliveries(task_id, phase)').limit(5),
    // latest calls with their transcript and tool-call counts (voice_sessions <- both)
    calls: d.from('voice_sessions')
      .select('id, started_at, transcript_turns(count), tool_call_events(count)')
      .order('started_at', { ascending: false }).limit(5),
    // recent deliveries with the robot that ran them (deliveries -> robots)
    deliveries: d.from('deliveries').select('task_id, phase, robots(phase)')
      .order('created_at', { ascending: false }).limit(5),
    // stock movements with the item they belong to (inventory_audit_log -> inventory_items)
    stock: d.from('inventory_audit_log').select('delta, created_at, inventory_items(name, stock_count)')
      .order('created_at', { ascending: false }).limit(5),
    // open front-desk escalations
    escalations: d.from('frontdesk_escalations').select('id', { count: 'exact', head: true }).eq('status', 'open'),
  };
  const results = await Promise.all(Object.entries(queries).map(async ([name, q]) => {
    const { data, count, error } = await q;
    return [name, error ? { error: error.message } : { rows: count ?? data?.length ?? 0 }] as const;
  }));
  const summary = Object.fromEntries(results);
  const ok = results.every(([, r]) => !('error' in r));
  // one line per run, success too, so the cron log shows it ran
  (ok ? console.log : console.error)('[cron/keepalive]', ok ? 'ok' : 'FAILED', JSON.stringify(summary));
  return Response.json({ ok, ...summary }, { status: ok ? 200 : 500 });
}
