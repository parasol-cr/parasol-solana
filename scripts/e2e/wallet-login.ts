// Signs a test account in to the running app the way Varial does (SEP-53 message signature), for the e2e
// scripts. Returns the Cookie header to send with requests made as that account. Test keys only.
import { createHash } from 'node:crypto';
import { Keypair } from '@stellar/stellar-sdk';

export async function walletCookie(base: string, secret: string): Promise<string> {
  const kp = Keypair.fromSecret(secret);
  const post = (path: string, body: unknown) =>
    fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const challenge = (await (await post('/api/session/challenge', { address: kp.publicKey() })).json()) as { token: string; message: string };
  const hash = createHash('sha256').update(Buffer.concat([Buffer.from('Stellar Signed Message:\n'), Buffer.from(challenge.message)])).digest();
  const res = await post('/api/session', { token: challenge.token, signature: Buffer.from(kp.sign(hash)).toString('base64') });
  if (!res.ok) throw new Error(`sign-in for ${kp.publicKey()} → ${res.status} ${await res.text()}`);
  return (res.headers.get('set-cookie') ?? '').split(';')[0]!;
}
