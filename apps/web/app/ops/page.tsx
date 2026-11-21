// /ops: the resolver's queue (E1-S4, E1-S5). Protections whose term ended, whose stored data show a
// candidate trigger, or whose outcome waits for settlement, with "post outcome" and "run settlement".
import Link from 'next/link';
import { getRequest, listArbiterActions, listProtections } from '@parasol/db';
import { getDb } from '../../lib/db';
import { loadFixtures } from '../../lib/fixtures';
import { usdc, utc } from '../../lib/format';
import { disputeWindowSeconds } from '../../lib/ops-config';
import { evaluateRequest, windowOf } from '../../lib/settlement';
import { runOpsAction } from './actions';

export const dynamic = 'force-dynamic';

type Row = { id: string; template: string; limit: bigint; termEnd: number; why: string; canPost: boolean; canSettle: boolean; pending: number };

async function queue(now: number): Promise<Row[]> {
  const db = await getDb();
  const rows: Row[] = [];
  for (const p of await listProtections(db, 'active')) {
    const r = (await getRequest(db, p.requestId))!;
    const pending = (await listArbiterActions(db, { requestId: p.requestId })).filter((a) => a.status === 'pending').length;
    let why = '';
    let canPost = false;
    let canSettle = false;
    if (p.outcome) {
      const ends = p.outcome.postedAt + windowOf(p.outcome, disputeWindowSeconds());
      why = `Outcome ${p.outcome.triggered ? 'triggered' : 'not triggered'}; dispute window ${now < ends ? `open until ${utc(ends)}` : 'closed'}`;
      canSettle = now >= ends;
    } else {
      let evaluation: string;
      try {
        const res = evaluateRequest(r, loadFixtures());
        evaluation = res.status === 'resolved' ? (res.outcome.triggered ? 'candidate trigger' : 'not triggered in data') : `no complete data (${res.reason})`;
        canPost = res.status === 'resolved' && (res.outcome.triggered || now >= r.termEnd);
      } catch (e) {
        evaluation = `data error: ${(e as Error).message}`;
      }
      if (!canPost && now < r.termEnd) continue; // nothing to do yet
      why = `${now >= r.termEnd ? 'Term ended' : 'Term running'}; ${evaluation}`;
    }
    rows.push({ id: p.requestId.toString(), template: r.templateId, limit: p.filledLimit, termEnd: r.termEnd, why, canPost, canSettle, pending });
  }
  return rows;
}

export default async function OpsPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const now = Math.floor(Date.now() / 1000);
  const rows = await queue(now);
  return (
    <main style={{ maxWidth: 1000, margin: '0 auto', padding: '32px 16px', display: 'grid', gap: 16 }}>
      <h1>Operations: resolver queue</h1>
      <p>
        Outcomes are computed from stored public data with their evidence; nothing is posted without complete data.
        Payouts to buyers wait for the <Link href="/ops/arbiter">arbiter</Link>.
      </p>
      {msg && <p role="status" style={{ background: '#eef', padding: 8 }}>{msg}</p>}
      <form action={runOpsAction} style={{ display: 'grid', gap: 12 }}>
        <label style={{ display: 'grid', gap: 4, maxWidth: 360 }}>
          Resolver token
          <input name="token" type="password" autoComplete="off" required />
        </label>
        {rows.length === 0 ? (
          <p>No protection needs an outcome or settlement right now.</p>
        ) : (
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <th align="left">Protection</th><th align="left">Template</th><th align="left">Filled limit</th>
                <th align="left">Term end</th><th align="left">Why it is here</th><th align="left">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} style={{ borderTop: '1px solid #ddd' }}>
                  <td><Link href={`/protections/${r.id}`}>#{r.id}</Link></td>
                  <td>{r.template}</td>
                  <td>{usdc(r.limit)}</td>
                  <td>{utc(r.termEnd)}</td>
                  <td>{r.why}{r.pending > 0 ? `; ${r.pending} waiting for the arbiter` : ''}</td>
                  <td style={{ display: 'flex', gap: 4 }}>
                    <button name="op" value={`outcome:${r.id}`} disabled={!r.canPost}>Post outcome</button>
                    <button name="op" value={`settle:${r.id}`} disabled={!r.canSettle}>Run settlement</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </form>
    </main>
  );
}
