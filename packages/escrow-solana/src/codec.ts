// Borsh encoding for the parasol_escrow Anchor program (solana/programs/parasol_escrow/src/lib.rs).
// Written by hand so the adapter needs no IDL or Anchor client: instruction data is an 8-byte
// discriminator (sha256("global:<name>")[0..8]) followed by the Borsh-encoded arguments, and the Escrow
// account is an 8-byte discriminator (sha256("account:Escrow")[0..8]) followed by its fields in order.
// Amounts are u64 as bigint (SPEC §1); nothing here touches floating point.
import { createHash } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';

export const MAX_PARTIES = 16;
export const MAX_ID_LEN = 64;
export const MAX_TITLE_LEN = 96;
export const MAX_EVIDENCE_LEN = 96;
const U64_MAX = (1n << 64n) - 1n;

export function sha256(data: string | Uint8Array): Buffer {
  return createHash('sha256').update(data).digest();
}

export function discriminator(namespace: 'global' | 'account', name: string): Buffer {
  return sha256(`${namespace}:${name}`).subarray(0, 8);
}

class Writer {
  private parts: Buffer[] = [];
  u8(v: number) {
    this.parts.push(Buffer.from([v]));
    return this;
  }
  u32(v: number) {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(v);
    this.parts.push(b);
    return this;
  }
  u64(v: bigint) {
    if (v < 0n || v > U64_MAX) throw new Error(`amount ${v} does not fit in u64`);
    const b = Buffer.alloc(8);
    b.writeBigUInt64LE(v);
    this.parts.push(b);
    return this;
  }
  bytes(v: Uint8Array) {
    this.parts.push(Buffer.from(v));
    return this;
  }
  string(v: string) {
    const b = Buffer.from(v, 'utf8');
    return this.u32(b.length).bytes(b);
  }
  pubkey(v: PublicKey) {
    return this.bytes(v.toBuffer());
  }
  done(): Buffer {
    return Buffer.concat(this.parts);
  }
}

class Reader {
  private o = 0;
  constructor(private readonly b: Buffer) {}
  u8() {
    const v = this.b.readUInt8(this.o);
    this.o += 1;
    return v;
  }
  u32() {
    const v = this.b.readUInt32LE(this.o);
    this.o += 4;
    return v;
  }
  u64() {
    const v = this.b.readBigUInt64LE(this.o);
    this.o += 8;
    return v;
  }
  bytes(n: number) {
    const v = this.b.subarray(this.o, this.o + n);
    if (v.length !== n) throw new Error('escrow account data is truncated');
    this.o += n;
    return v;
  }
  string() {
    return this.bytes(this.u32()).toString('utf8');
  }
  pubkey() {
    return new PublicKey(this.bytes(32));
  }
}

export type CreateArgs = {
  engagementHash: Buffer;
  engagementId: string;
  title: string;
  kind: 0 | 1;
  amount: bigint;
  resolver: PublicKey;
  arbiter: PublicKey;
  receiver: PublicKey;
  parties: PublicKey[];
};

export function encodeCreate(a: CreateArgs): Buffer {
  if (a.engagementHash.length !== 32) throw new Error('engagement hash must be 32 bytes');
  const w = new Writer()
    .bytes(discriminator('global', 'create'))
    .bytes(a.engagementHash)
    .string(a.engagementId)
    .string(a.title)
    .u8(a.kind)
    .u64(a.amount)
    .pubkey(a.resolver)
    .pubkey(a.arbiter)
    .pubkey(a.receiver)
    .u32(a.parties.length);
  for (const p of a.parties) w.pubkey(p);
  return w.done();
}

export function encodeFund(amount: bigint): Buffer {
  return new Writer().bytes(discriminator('global', 'fund')).u64(amount).done();
}

export function encodeRelease(evidence: string): Buffer {
  return new Writer().bytes(discriminator('global', 'release_to_receiver')).string(evidence).done();
}

export function encodeOpenDispute(evidence: string): Buffer {
  return new Writer().bytes(discriminator('global', 'open_dispute')).string(evidence).done();
}

export function encodeAddParties(parties: PublicKey[]): Buffer {
  const w = new Writer().bytes(discriminator('global', 'add_parties')).u32(parties.length);
  for (const p of parties) w.pubkey(p);
  return w.done();
}

export function encodeResolve(amounts: bigint[]): Buffer {
  const w = new Writer().bytes(discriminator('global', 'resolve')).u32(amounts.length);
  for (const a of amounts) w.u64(a);
  return w.done();
}

export const STATUS = ['created', 'funded', 'disputed', 'released', 'resolved'] as const;

export type EscrowAccount = {
  admin: PublicKey;
  resolver: PublicKey;
  arbiter: PublicKey;
  receiver: PublicKey;
  mint: PublicKey;
  vault: PublicKey;
  engagementHash: Buffer;
  engagementId: string;
  title: string;
  kind: 'bid' | 'deposit';
  status: (typeof STATUS)[number];
  amount: bigint;
  funded: bigint;
  evidence: string;
  parties: PublicKey[];
  payouts: { to: PublicKey; amount: bigint }[];
  bump: number;
  vaultBump: number;
};

export function decodeEscrow(data: Buffer): EscrowAccount {
  if (!data.subarray(0, 8).equals(discriminator('account', 'Escrow'))) throw new Error('not a Parasol escrow account');
  const r = new Reader(data.subarray(8));
  const admin = r.pubkey();
  const resolver = r.pubkey();
  const arbiter = r.pubkey();
  const receiver = r.pubkey();
  const mint = r.pubkey();
  const vault = r.pubkey();
  const engagementHash = Buffer.from(r.bytes(32));
  const engagementId = r.string();
  const title = r.string();
  const kindCode = r.u8();
  const statusCode = r.u8();
  const amount = r.u64();
  const funded = r.u64();
  const evidence = r.string();
  const parties = Array.from({ length: r.u32() }, () => r.pubkey());
  const payouts = Array.from({ length: r.u32() }, () => ({ to: r.pubkey(), amount: r.u64() }));
  const bump = r.u8();
  const vaultBump = r.u8();
  const status = STATUS[statusCode];
  if (!status || kindCode > 1) throw new Error('escrow account has an unknown status or kind');
  return {
    admin,
    resolver,
    arbiter,
    receiver,
    mint,
    vault,
    engagementHash,
    engagementId,
    title,
    kind: kindCode === 0 ? 'bid' : 'deposit',
    status,
    amount,
    funded,
    evidence,
    parties,
    payouts,
    bump,
    vaultBump,
  };
}

/** Test helper and program mirror: the bytes the program writes for an Escrow account. */
export function encodeEscrowAccount(e: EscrowAccount): Buffer {
  const w = new Writer()
    .bytes(discriminator('account', 'Escrow'))
    .pubkey(e.admin)
    .pubkey(e.resolver)
    .pubkey(e.arbiter)
    .pubkey(e.receiver)
    .pubkey(e.mint)
    .pubkey(e.vault)
    .bytes(e.engagementHash)
    .string(e.engagementId)
    .string(e.title)
    .u8(e.kind === 'bid' ? 0 : 1)
    .u8(STATUS.indexOf(e.status))
    .u64(e.amount)
    .u64(e.funded)
    .string(e.evidence)
    .u32(e.parties.length);
  for (const p of e.parties) w.pubkey(p);
  w.u32(e.payouts.length);
  for (const p of e.payouts) w.pubkey(p.to).u64(p.amount);
  return w.u8(e.bump).u8(e.vaultBump).done();
}

/** Cuts a UTF-8 string to at most `max` bytes without splitting a character. */
export function truncateUtf8(s: string, max: number): string {
  let out = '';
  let used = 0;
  for (const ch of s) {
    const n = Buffer.byteLength(ch, 'utf8');
    if (used + n > max) break;
    out += ch;
    used += n;
  }
  return out;
}
