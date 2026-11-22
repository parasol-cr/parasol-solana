'use server';
// Server actions behind /ops (E1-S4, E1-S5). Each one checks the resolver token typed on the page.
import { redirect } from 'next/navigation';
import { getDb } from '../../lib/db';
import { ruleNow } from '../../lib/demo-clock';
import { getEscrow } from '../../lib/escrow';
import { loadFixtures } from '../../lib/fixtures';
import { disputeWindowSeconds, isResolverToken } from '../../lib/ops-config';
import { postProtectionOutcome, settleProtection } from '../../lib/settlement';

export async function runOpsAction(form: FormData): Promise<void> {
  const token = String(form.get('token') ?? '');
  const [op, id] = String(form.get('op') ?? '').split(':');
  let msg: string;
  if (!isResolverToken(token)) msg = 'Resolver token required.';
  else if (!id || !/^\d+$/.test(id)) msg = 'Unknown protection.';
  else {
    const now = await ruleNow();
    const db = await getDb();
    if (op === 'outcome') {
      const r = await postProtectionOutcome(db, BigInt(id), now, loadFixtures(), disputeWindowSeconds());
      msg = r.ok ? `Outcome posted for #${id}: ${r.outcome.triggered ? 'triggered' : 'not triggered'}.` : `#${id}: ${r.message}`;
    } else if (op === 'settle') {
      const r = await settleProtection(db, getEscrow(), BigInt(id), now, disputeWindowSeconds());
      msg = `Settlement #${id}: ${r.shares.map((s) => `${s.result}${s.reason ? ` (${s.reason})` : ''}`).join(', ') || 'no shares'}.`;
    } else msg = 'Unknown action.';
  }
  redirect(`/ops?msg=${encodeURIComponent(msg)}`);
}
