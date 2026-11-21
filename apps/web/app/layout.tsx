import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Parasol by Avantus',
  description: 'An open risk market: no policies, no adjusters, just public data and code.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: 'system-ui, sans-serif' }}>
        <div role="status" style={{ background: '#7a2e00', color: '#fff', padding: '8px 16px', fontWeight: 600 }}>
          TEST NETWORK — TEST USDC ONLY
        </div>
        {children}
      </body>
    </html>
  );
}
