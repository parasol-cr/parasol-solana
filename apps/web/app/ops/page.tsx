// /ops: the resolver's queue (E1-S4, E1-S5). Protections whose term ended, whose stored data show a
// candidate trigger, or whose outcome waits for settlement, with "post outcome" and "run settlement".
import Link from 'next/link';
import { getRequest, listArbiterActions, listProtections } from '@parasol/db';
import { getDb } from '../../lib/db';
import { ruleNow } from '../../lib/demo-clock';
import { loadFixtures } from '../../lib/fixtures';
import { utc } from '../../lib/format';
import { disputeWindowSeconds } from '../../lib/ops-config';
import { evaluateRequest, windowOf } from '../../lib/settlement';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Callout } from '../../components/Callout';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { Field, Input } from '../../components/Field';
import { Money } from '../../components/Money';
import { runOpsAction } from './actions';
import './ops.css';

export const dynamic = 'force-dynamic';

type Row = { id: string; template: string; limit: bigint; termEnd: number; why: string; canPost: boolean; canSettle: boolean; pending: number };

async function queue(now: number): Promise<Row[]> {
  const db = await getDb();
  const rows: Row[] = [];
  for (const p of await listProtections(db, 'active')) {
    const r = (await getRequest(db, p.requestId))!;
    if (r.demo) continue; // demo protections (D36) settle on their own in the test view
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
  const now = await ruleNow();
  const rows = await queue(now);
  return (
    <main className="ps-container ops">
      <header className="ops-head">
        <span className="ps-eyebrow">Operations</span>
        <h1>Resolver queue</h1>
        <p>
          Outcomes are computed from stored public data with their evidence; nothing is posted without complete data. Payouts to buyers wait for
          the <Link href="/ops/arbiter">arbiter</Link>.
        </p>
      </header>
      {msg && (
        <Callout tone="info" role="status">
          {msg}
        </Callout>
      )}
      <form action={runOpsAction}>
        <Card
          title="Needs action"
          headingId="queue"
          actions={
            <Badge tone={rows.length ? 'warn' : 'ok'} glyph={rows.length ? 'clock' : 'check'}>
              {rows.length} in queue
            </Badge>
          }
        >
          <div className="ops-toolbar">
            <Field label="Resolver token" hint="Required to post outcomes and run settlements.">
              {(p) => <Input {...p} name="token" type="password" autoComplete="off" required />}
            </Field>
          </div>
          {rows.length === 0 ? (
            <EmptyState title="Nothing to resolve">No protection needs an outcome or settlement right now.</EmptyState>
          ) : (
            <div className="ops-table-wrap">
              <table className="ops-table">
                <thead>
                  <tr>
                    <th scope="col">Protection</th>
                    <th scope="col">Template</th>
                    <th scope="col">Filled limit</th>
                    <th scope="col">Term end</th>
                    <th scope="col">Why it is here</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <Link href={`/protections/${r.id}`}>#{r.id}</Link>
                      </td>
                      <td>
                        <code>{r.template}</code>
                      </td>
                      <td className="ops-nowrap">
                        <Money value={r.limit} maxFraction={0} />
                      </td>
                      <td className="ops-nowrap">{utc(r.termEnd)}</td>
                      <td>
                        {r.why}
                        {r.pending > 0 ? (
                          <>
                            {' '}
                            <Badge tone="warn" glyph="clock">
                              {r.pending} waiting for the arbiter
                            </Badge>
                          </>
                        ) : null}
                      </td>
                      <td>
                        <div className="ops-actions">
                          <Button type="submit" size="sm" name="op" value={`outcome:${r.id}`} disabled={!r.canPost}>
                            Post outcome
                          </Button>
                          <Button type="submit" size="sm" variant="secondary" name="op" value={`settle:${r.id}`} disabled={!r.canSettle}>
                            Run settlement
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </form>
    </main>
  );
}
