// /verify: check a published clearing in your own browser (SOL-H03). Both views; the server only serves data.
import type { Metadata } from 'next';
import { Verifier } from './Verifier';
import './verify.css';

export const metadata: Metadata = {
  title: 'Verify an auction · Parasol',
  description: 'Recompute a published Parasol clearing in your browser and check its SHA-256 fingerprint.',
};

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const { request } = await searchParams;
  const initialId = typeof request === 'string' && /^\d+$/.test(request) ? request : '';
  return (
    <main className="ps-container vf-page">
      <span className="ps-eyebrow">Independent check</span>
      <h1>Verify an auction</h1>
      <p className="vf-page__lede">
        Load a cleared request and this page recomputes its result in your browser, with the same auction engine Parasol runs, and checks the
        published SHA-256 fingerprint. Parasol&apos;s server sends only the data, never the verdict.
      </p>
      <Verifier initialId={initialId} />
    </main>
  );
}
