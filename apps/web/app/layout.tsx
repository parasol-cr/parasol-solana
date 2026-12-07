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
import { ViewModeProvider } from '../components/view/ViewMode';
import { LanguageProvider } from '../components/i18n/Language';
import { getLang, getViewMode } from '../lib/view-mode-server';
import { DemoClock } from './_demo/DemoClock';
import { CHAIN_NAME } from '../lib/chain';

export const metadata: Metadata = {
  title: 'Parasol · Open Risk Market',
  description: 'Open Risk Market. Let the bids price the risk. Parasol is not an insurer: the operator publishes results from public data and an arbiter signs payouts.',
  applicationName: 'Parasol',
  openGraph: {
    title: 'Parasol · Open Risk Market',
    description: `Let the bids price the risk. Protection against extreme rain and wildfire, backed by anyone, on ${CHAIN_NAME}.`,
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

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Commercial or test view (D34), chosen per visitor; the demo clock and every test tool only exist in the test view.
  const view = await getViewMode();
  // Spanish is applied on the client (E14); data-lang hides the page until then so no English flashes.
  const lang = await getLang();
  return (
    <html lang="en" data-view={view} data-lang={lang}>
      <body>
        <LanguageProvider initial={lang}>
        <AmbientWeather />
        <RevealOnScroll />
        <ViewModeProvider initial={view}>
        <WalletProvider>
          <a href="#main" className="ps-skip">
            Skip to content
          </a>
          {view === 'test' ? <DemoClock /> : null}
          <SiteHeader view={view} />
          <div id="main" className="ps-main" tabIndex={-1}>
            {children}
          </div>
          <SiteFooter view={view} />
        </WalletProvider>
        </ViewModeProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
