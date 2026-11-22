import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/inter/index.css';
import '@fontsource-variable/montserrat/index.css';
import '@fontsource/ibm-plex-mono/400.css';
import './globals.css';
import '../components/components.css';
import { AmbientWeather } from '../components/AmbientWeather';
import { RevealOnScroll } from '../components/RevealOnScroll';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';
import { WalletProvider } from '../components/wallet/WalletProvider';
import { DemoClock } from './_demo/DemoClock';

export const metadata: Metadata = {
  title: 'Parasol · Open Risk Market',
  description: 'Open Risk Market. Let the bids price the risk. Parasol is not an insurer: the operator publishes results from public data and an arbiter signs testnet payouts.',
  applicationName: 'Parasol',
  openGraph: {
    title: 'Parasol · Open Risk Market',
    description: 'Let the bids price the risk. Protection against extreme rain and wildfire, backed by anyone, on the Stellar test network.',
    siteName: 'Parasol',
    type: 'website',
  },
  twitter: { card: 'summary_large_image', title: 'Parasol · Open Risk Market', description: 'Let the bids price the risk.' },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#270223' },
    { media: '(prefers-color-scheme: dark)', color: '#270223' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AmbientWeather />
        <RevealOnScroll />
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
