import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/ibm-plex-sans/index.css';
import '@fontsource-variable/source-serif-4/index.css';
import '@fontsource/ibm-plex-mono/400.css';
import './globals.css';
import '../components/components.css';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';
import { WalletProvider } from '../components/wallet/WalletProvider';
import { DemoClock } from './_demo/DemoClock';

export const metadata: Metadata = {
  title: 'Parasol by Avantus',
  description: 'An open risk market: no policies, no adjusters, just public data and code.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f4ee' },
    { media: '(prefers-color-scheme: dark)', color: '#0d1318' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <WalletProvider>
          <a href="#main" className="ps-skip">
            Skip to content
          </a>
          <DemoClock />
          <SiteHeader />
          <div id="main" className="ps-main" tabIndex={-1}>
            {children}
          </div>
          <SiteFooter />
        </WalletProvider>
      </body>
    </html>
  );
}
