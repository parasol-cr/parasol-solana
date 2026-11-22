// Spike E0-S2 page: lets the arbiter sign the dispute resolution built in spike E0-S1.
// Throwaway: delete after E1 (docs/BACKLOG.md). Test network only.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { notFound } from 'next/navigation';
import { SignPanel } from './SignPanel';

export const dynamic = 'force-dynamic';

const ROOT = join(process.cwd(), '../..');

function load() {
  const xdrPath = join(ROOT, 'scripts/spikes/arbiter-resolve.xdr.txt');
  const statePath = join(ROOT, 'scripts/spikes/tw-state.json');
  const unsignedXdr = existsSync(xdrPath) ? readFileSync(xdrPath, 'utf8').trim() : '';
  const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {};
  const env = readFileSync(join(ROOT, '.env.local'), 'utf8');
  const arbiter = /^ARBITER_ADDRESS=(.*)$/m.exec(env)?.[1]?.trim() ?? '';
  return { unsignedXdr, dispute: state.dispute as { contractId?: string; distributions?: { address: string; amount: number }[] } | undefined, arbiter };
}

export default function SpikePage() {
  // Development only: it reads the root .env.local, which a deployment does not have.
  if (process.env.NODE_ENV === 'production') notFound();
  const { unsignedXdr, dispute, arbiter } = load();
  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: '32px 16px', display: 'grid', gap: 16 }}>
      <h1>Spike: arbiter signs a dispute resolution</h1>
      {!unsignedXdr ? (
        <p>No resolution to sign. Run <code>node scripts/spikes/tw.ts dispute</code> first.</p>
      ) : (
        <>
          <p>Escrow: <code>{dispute?.contractId}</code></p>
          <h2>Resolution Trustless Work built</h2>
          <ul>
            {dispute?.distributions?.map((d) => (
              <li key={d.address}><code>{d.address}</code> receives <strong>{d.amount} USDC</strong></li>
            ))}
          </ul>
          <SignPanel unsignedXdr={unsignedXdr} arbiter={arbiter} />
        </>
      )}
    </main>
  );
}
