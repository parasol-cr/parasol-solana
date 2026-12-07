import Link from 'next/link';
import { HeaderMenu } from './HeaderMenu';
import { NavLinks } from './NavLinks';
import { ParasolMark } from './ParasolMark';
import type { ViewMode } from '../lib/view-mode';
import { LanguageToggle } from './i18n/Language';
import { ViewToggle } from './view/ViewToggle';
import { WalletButton } from './wallet/WalletButton';
import { TESTNET_NAME } from '../lib/chain';

export function SiteHeader({ view }: { view: ViewMode }) {
  return (
    <header className="ps-header">
      {/* The test-network tape belongs to the test view (D34). */}
      {view === 'test' ? (
        <div className="ps-tape" role="note" aria-label="Network notice">
          <span className="ps-tape__text">
            <strong>TEST NETWORK — TEST USDC ONLY</strong>
            <span className="ps-tape__sub"> · {TESTNET_NAME}. Nothing here is real money.</span>
          </span>
        </div>
      ) : null}
      <div className="ps-header__bar">
        <div className="ps-container ps-header__inner">
          <Link href="/" className="ps-brand">
            <span className="ps-brand__mark">
              <ParasolMark size={28} tone="on-dark" />
            </span>
            <span className="ps-brand__name">Parasol</span>
          </Link>
          <HeaderMenu>
            <NavLinks />
            <ViewToggle />
            <LanguageToggle />
            <WalletButton />
          </HeaderMenu>
        </div>
      </div>
    </header>
  );
}
