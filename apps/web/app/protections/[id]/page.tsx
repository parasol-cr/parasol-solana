// /protections/:id (E1-S6, SPEC §9 screen 4).
import { notFound } from 'next/navigation';
import { getDb } from '../../../lib/db';
import { ruleNow } from '../../../lib/demo-clock';
import { getEscrow } from '../../../lib/escrow';
import { evidenceFor } from '../../../lib/evidence';
import { disputeWindowSeconds } from '../../../lib/ops-config';
import { loadProtectionView } from '../../../lib/protection-view';
import { ProtectionView } from './ProtectionView';

export const dynamic = 'force-dynamic';

export default async function ProtectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const view = await loadProtectionView(await getDb(), getEscrow(), BigInt(id), disputeWindowSeconds());
  if (!view) notFound();
  return <ProtectionView view={view} now={await ruleNow()} evidence={evidenceFor(view.request, view.protection.outcome)} />;
}
