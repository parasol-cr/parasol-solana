// /ops/arbiter: resolutions waiting for the arbiter's signature (E1-S5, D22). Payouts to buyers today;
// clearing splits and partial refunds use the same queue.
import Link from 'next/link';
import { getRequest, listPendingArbiterActions } from '@parasol/db';
import { getDb } from '../../../lib/db';
import { utc } from '../../../lib/format';
import { Address } from '../../../components/Address';
import { Badge } from '../../../components/Badge';
import { Card } from '../../../components/Card';
import { EmptyState } from '../../../components/EmptyState';
import { Money } from '../../../components/Money';
import '../ops.css';
import { arbiterAddress, escrowAdapterName } from '../../../lib/ops-config';
import { ArbiterPanel } from './ArbiterPanel';
import { isChainAddress } from '../../../lib/chain';

export const dynamic = 'force-dynamic';

export default async function ArbiterPage() {
  const db = await getDb();
  // Demo requests (D36) are resolved by the demo arbiter on the server: the arbiter's queue lists real ones only.
  const actions = [];
  for (const a of await listPendingArbiterActions(db)) if (!(await getRequest(db, a.requestId))?.demo) actions.push(a);
  return (
    <main className="ps-container ops">
      <Link href="/ops" className="ops-back">
        ← Operations
      </Link>
      <header className="ops-head">
        <span className="ps-eyebrow">Operations · arbiter</span>
        <h1>Pending resolutions</h1>
        <p>
          Each resolution sends an escrow to the parties listed. Check the evidence on the protection page before signing. The transaction is
          built when you sign, because it expires within minutes.
        </p>
      </header>
      {actions.length === 0 ? (
        <EmptyState title="Nothing to sign">Nothing is waiting for a signature.</EmptyState>
      ) : (
        <>
          <Card
            title="Waiting for a signature"
            headingId="pending"
            actions={
              <Badge tone="warn" glyph="clock">
                {actions.length} pending
              </Badge>
            }
          >
            <div className="ops-table-wrap">
              <table className="ops-table">
                <thead>
                  <tr>
                    <th scope="col">Action</th>
                    <th scope="col">Kind</th>
                    <th scope="col">Protection</th>
                    <th scope="col">Escrow</th>
                    <th scope="col">Send to</th>
                    <th scope="col">Evidence</th>
                    <th scope="col">Queued</th>
                  </tr>
                </thead>
                <tbody>
                  {actions.map((a) => (
                    <tr key={a.id.toString()}>
                      <td>{a.id.toString()}</td>
                      <td>
                        <Badge tone="info">{a.purpose.replace(/_/g, ' ')}</Badge>
                      </td>
                      <td>
                        <Link href={`/protections/${a.requestId}`}>#{a.requestId.toString()}</Link>
                      </td>
                      <td>
                        <Address value={a.escrowId} kind="contract" link={/^C[A-Z2-7]{55}$/.test(a.escrowId)} />
                      </td>
                      <td>
                        {a.distributions.map((d) => (
                          <div key={d.to} className="ops-nowrap">
                            <Address value={d.to} kind="account" link={isChainAddress(d.to)} />: <Money value={d.amount} maxFraction={0} />
                          </div>
                        ))}
                      </td>
                      <td>
                        <code title={a.evidenceRef}>{a.evidenceRef.slice(0, 12)}…</code>
                      </td>
                      <td className="ops-nowrap">{utc(a.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <ArbiterPanel arbiter={arbiterAddress()} actionIds={actions.map((a) => a.id.toString())} inMemory={escrowAdapterName() === 'memory'} />
        </>
      )}
    </main>
  );
}
