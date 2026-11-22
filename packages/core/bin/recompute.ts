#!/usr/bin/env node
// Recompute a published clearing yourself (E5-S2, D10): `recompute <url>` downloads the published inputs,
// runs clear() and checks the published SHA-256. Exit code 0 match, 1 mismatch, 2 usage or download error.
//   node packages/core/bin/recompute.ts https://<host>/api/requests/34/clearing
//   corepack pnpm recompute https://<host>/requests/34
// Runs on Node 22.18+ type stripping. The sources import siblings without an extension (bundler style), so
// this resolves those to `.ts` before loading them; hence the dynamic import below.
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (e) {
      if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
      throw e;
    }
  },
});

const { runRecompute } = await import('../src/recompute.ts');
process.exitCode = await runRecompute(process.argv.slice(2), fetch, (line: string) => console.log(line));
