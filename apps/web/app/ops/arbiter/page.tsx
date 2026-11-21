// /ops/arbiter: resolutions waiting for the arbiter's signature (E1-S5, D22). Payouts to buyers today;
// clearing splits and partial refunds use the same queue.
import Link from 'next/link';
import { listPendingArbiterActions } from '@parasol/db';
import { getDb } from '../../../lib/db';
import { shortAddr, usdc, utc } from '../../../lib/format';
import { arbiterAddress, escrowAdapterName } from '../../../lib/ops-config';
import { ArbiterPanel } from './ArbiterPanel';

export const dynamic = 'force-dynamic';

export default async function ArbiterPage() {
  const actions = await listPendingArbiterActions(await getDb());
  return (
    <main style={{ maxWidth: 900, margin: '0 auto', padding: '32px 16px', display: 'grid', gap: 16 }}>
      <p><Link href="/ops">← Operations</Link></p>
      <h1>Arbiter: pending resolutions</h1>
      <p>
        Each resolution sends an escrow to the parties listed. Check the evidence on the protection page before
        signing. The transaction is built when you sign, because it expires within minutes.
      </p>
      {actions.length === 0 ? (
        <p>Nothing is waiting for a signature.</p>
      ) : (
        <>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <th align="left">Action</th><th align="left">Kind</th><th align="left">Protection</th>
                <th align="left">Escrow</th><th align="left">Send to</th><th align="left">Evidence</th><th align="left">Queued</th>
              </tr>
            </thead>
            <tbody>
              {actions.map((a) => (
                <tr key={a.id.toString()} style={{ borderTop: '1px solid #ddd' }}>
                  <td>{a.id.toString()}</td>
                  <td>{a.purpose}</td>
                  <td><Link href={`/protections/${a.requestId}`}>#{a.requestId.toString()}</Link></td>
                  <td><code>{shortAddr(a.escrowId)}</code></td>
                  <td>
                    {a.distributions.map((d) => (
                      <div key={d.to}><code title={d.to}>{shortAddr(d.to)}</code>: {usdc(d.amount)}</div>
                    ))}
                  </td>
                  <td><code title={a.evidenceRef}>{a.evidenceRef.slice(0, 12)}…</code></td>
                  <td>{utc(a.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ArbiterPanel arbiter={arbiterAddress()} actionIds={actions.map((a) => a.id.toString())} inMemory={escrowAdapterName() === 'memory'} />
        </>
      )}
    </main>
  );
}
