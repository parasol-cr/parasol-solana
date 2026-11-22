// Everything the protection page shows (E1-S6, SPEC §9 screen 4), read from the database and the escrow port.
import { TEMPLATE_INFO, type Distribution, type EscrowPort, type TemplateSource } from '@parasol/core';
import {
  getProtection,
  getRequest,
  listArbiterActions,
  listBids,
  listDisputes,
  listEscrows,
  type ArbiterActionRecord,
  type Db,
  type DisputeRecord,
  type EscrowRecord,
  type ProtectionRecord,
  type ProtectionRequestRecord,
} from '@parasol/db';
import { windowOf } from './settlement';

/** amount: filled at clearing; offered: the bid's capacity (D28: the unused part stays locked until settlement). */
export type ShareView = { bidId: bigint; backer: string; amount: bigint; offered?: bigint; escrow?: EscrowRecord; payouts: Distribution[] };

export type ProtectionView = {
  request: ProtectionRequestRecord;
  protection: ProtectionRecord;
  source?: TemplateSource;
  shares: ShareView[];
  deposit?: EscrowRecord;
  disputeWindowEndsAt?: number;
  arbiterActions: ArbiterActionRecord[];
  /** Challenges to the outcome (E4-S4), oldest first. */
  disputes: DisputeRecord[];
};

export async function loadProtectionView(db: Db, escrow: EscrowPort, requestId: bigint, fallbackWindowSeconds: number): Promise<ProtectionView | undefined> {
  const request = await getRequest(db, requestId);
  const protection = request && (await getProtection(db, requestId));
  if (!request || !protection) return undefined;
  const escrows = await listEscrows(db, requestId);
  const shares: ShareView[] = [];
  const bids = await listBids(db, requestId);
  for (const s of protection.shares) {
    const e = escrows.find((x) => x.kind === 'bid' && x.bidId === s.bidId);
    let payouts: Distribution[] = [];
    if (e) {
      try {
        payouts = (await escrow.get(e.contractId)).payouts;
      } catch {
        payouts = []; // the port may not know this escrow (e.g. a restarted in-memory adapter); the row status still shows
      }
    }
    const offered = bids.find((b) => b.id === s.bidId)?.capacity;
    const row: ShareView = { ...s, payouts, ...(offered !== undefined ? { offered } : {}) };
    shares.push(e ? { ...row, escrow: e } : row);
  }
  const view: ProtectionView = { request, protection, shares, arbiterActions: await listArbiterActions(db, { requestId }), disputes: await listDisputes(db, requestId) };
  const source = TEMPLATE_INFO.find((t) => t.id === request.templateId)?.source;
  if (source) view.source = source;
  const deposit = escrows.find((x) => x.kind === 'deposit');
  if (deposit) view.deposit = deposit;
  if (protection.outcome) view.disputeWindowEndsAt = protection.outcome.postedAt + windowOf(protection.outcome, fallbackWindowSeconds);
  return view;
}
