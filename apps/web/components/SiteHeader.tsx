import Link from 'next/link';
import { NavLinks } from './NavLinks';
import { ParasolMark } from './ParasolMark';
import { WalletButton } from './wallet/WalletButton';

export function SiteHeader() {
  return (
    <header className="ps-header">
      <div className="ps-tape" role="note" aria-label="Network notice">
        <span className="ps-tape__text">
          <strong>TEST NETWORK — TEST USDC ONLY</strong>
          <span className="ps-tape__sub"> · Stellar testnet. Nothing here is real money.</span>
        </span>
      </div>
      <div className="ps-header__bar">
        <div className="ps-container ps-header__inner">
          <Link href="/" className="ps-brand">
            <span className="ps-brand__mark">
              <ParasolMark size={26} />
            </span>
            <span className="ps-brand__name">Parasol</span>
            <span className="ps-brand__by">by Avantus</span>
          </Link>
          <div className="ps-header__end">
            <NavLinks />
            <WalletButton />
          </div>
        </div>
      </div>
    </header>
  );
}
