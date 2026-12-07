// Which chain this deployment settles on (D8 Stellar by default, D35 Solana devnet). Client-safe: read from
// NEXT_PUBLIC_CHAIN at build time so server and browser agree. Test networks only (D18).
export type Chain = 'stellar' | 'solana';

export const CHAIN: Chain = process.env.NEXT_PUBLIC_CHAIN === 'solana' ? 'solana' : 'stellar';
export const isSolana = (): boolean => CHAIN === 'solana';

const STELLAR_ACCOUNT = /^G[A-Z2-7]{55}$/;
const STELLAR_CONTRACT = /^C[A-Z2-7]{55}$/;
const STELLAR_TX = /^[0-9a-f]{64}$/;
/** Base58 Ed25519 public key (32 bytes encode to 32–44 characters). */
const SOLANA_ACCOUNT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
/** Base58 transaction signature (64 bytes encode to 86–88 characters). */
const SOLANA_TX = /^[1-9A-HJ-NP-Za-km-z]{86,88}$/;

/** True for an account address on this deployment's chain (G… on Stellar, base58 on Solana). */
export function isChainAddress(a: unknown, chain: Chain = CHAIN): a is string {
  return typeof a === 'string' && (chain === 'solana' ? SOLANA_ACCOUNT : STELLAR_ACCOUNT).test(a);
}

export const addressRule = (chain: Chain = CHAIN): string =>
  chain === 'solana' ? 'must be a Solana account address (base58, 32–44 characters)' : 'must be a Stellar account address (G…, 56 characters)';

export const addressHint = (chain: Chain = CHAIN): string =>
  chain === 'solana' ? 'Enter a Solana address (base58, 32–44 characters).' : 'Enter a G… address (56 characters).';

export const networkLabel = (chain: Chain = CHAIN): string => (chain === 'solana' ? 'Solana Devnet' : 'Stellar Test Network');
export const walletLabel = (chain: Chain = CHAIN): string => (chain === 'solana' ? 'Phantom or Solflare' : 'Varial');
export const explorerName = (chain: Chain = CHAIN): string => (chain === 'solana' ? 'Solana Explorer' : 'Stellar Expert');

export type ExplorerKind = 'account' | 'contract' | 'tx';

/** Explorer link on the test network; Solana escrows are accounts (program-derived addresses). */
export function explorerLink(value: string, kind?: ExplorerKind, chain: Chain = CHAIN): string {
  if (chain === 'solana') {
    const k = kind ?? (SOLANA_TX.test(value) ? 'tx' : 'account');
    return `https://explorer.solana.com/${k === 'tx' ? 'tx' : 'address'}/${value}?cluster=devnet`;
  }
  const k: ExplorerKind = kind ?? (value.startsWith('C') && value.length === 56 ? 'contract' : value.length === 64 ? 'tx' : 'account');
  return `https://stellar.expert/explorer/testnet/${k}/${value}`;
}

/** In-memory ids (`mem-…`, `memtx-…`) have no explorer page. */
export function isOnChainId(id: string, chain: Chain = CHAIN): boolean {
  if (chain === 'solana') return SOLANA_ACCOUNT.test(id) || SOLANA_TX.test(id);
  return STELLAR_CONTRACT.test(id) || STELLAR_TX.test(id);
}

/** Chain names in on-screen copy. Each Solana variant has its Spanish entry in lib/i18n/es.ts. */
export const CHAIN_NAME: 'Solana' | 'Stellar' = CHAIN === 'solana' ? 'Solana' : 'Stellar';
/** "Solana devnet" / "Stellar testnet". */
export const TESTNET_NAME = CHAIN === 'solana' ? 'Solana devnet' : 'Stellar testnet';
/** "Solana test network" / "Stellar test network". */
export const TEST_NETWORK = `${CHAIN_NAME} test network`;
