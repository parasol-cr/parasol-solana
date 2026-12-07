// /protections/:id (E1-S6, SPEC §9 screen 4).
import { notFound } from 'next/navigation';
import { getDb } from '../../../lib/db';
import { ruleNow } from '../../../lib/demo-clock';
import { getEscrow } from '../../../lib/escrow';
import { evidenceFor } from '../../../lib/evidence';
import { disputeWindowSeconds } from '../../../lib/ops-config';
import { loadProtectionView } from '../../../lib/protection-view';
import { dbForRequest } from '../../../lib/sample-view';
import { getViewMode } from '../../../lib/view-mode-server';
import { ProtectionView } from './ProtectionView';

export const dynamic = 'force-dynamic';

export default async function ProtectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  // A sample protection (D34) only exists in the test view and reads the sample market's database and escrow.
  const mode = await getViewMode();
  const source = await dbForRequest(id, mode, getDb);
  if (!source) notFound();
  const view = await loadProtectionView(source.db, source.escrow ?? getEscrow(), BigInt(id), disputeWindowSeconds());
  if (!view) notFound();
  // A demo protection (D36) exists only in the test view; the commercial view never shows one.
  if (view.request.demo && mode !== 'test') notFound();
  return (
    <ProtectionView
      view={view}
      now={source.sample ? Math.floor(Date.now() / 1000) : await ruleNow()}
      evidence={source.sample ? undefined : evidenceFor(view.request, view.protection.outcome)}
      sample={source.sample}
      testView={mode === 'test'}
    />
  );
}
