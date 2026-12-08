import type { ViewMode } from '../lib/view-mode';
import { ParasolMark } from './ParasolMark';
import { CHAIN_NAME, TEST_NETWORK, isSolana } from '../lib/chain';

/** Data credits (SPEC §12) and the custody promise, on every page. */
export function SiteFooter({ view }: { view: ViewMode }) {
  const test = view === 'test';
  return (
    <footer className="ps-footer">
      <div className="ps-container ps-footer__inner">
        <div className="ps-footer__brand">
          <p className="ps-footer__name">
            <ParasolMark size={24} tone="on-dark" /> Parasol
          </p>
          <p className="ps-footer__tag">
            <span>Open Risk Market</span> Let the bids price the risk
          </p>
          <p className="ps-footer__promise">
            {isSolana()
              ? 'Parasol is not an insurer. It never holds your funds or your keys: collateral sits in escrows of the Parasol escrow program on '
              : 'Parasol is not an insurer. It never holds your funds or your keys: collateral sits in Trustless Work escrows on '}
            {test ? `the ${TEST_NETWORK}` : CHAIN_NAME}. The operator publishes the result using public data. An
            arbiter signs the {test ? 'testnet payout.' : 'payout.'}
          </p>
        </div>
        <div>
          <h2 className="ps-footer__heading">Data credits</h2>
          <ul className="ps-footer__credits">
            <li>
              <a href="https://open-meteo.com/" rel="noreferrer">
                Open-Meteo
              </a>{' '}
              (CC BY 4.0) with{' '}
              <a href="https://cds.climate.copernicus.eu/" rel="noreferrer">
                Copernicus Climate Change Service (ERA5)
              </a>
              . Contains modified Copernicus Climate Change Service information.
            </li>
            <li>
              <a href="https://data-nifc.opendata.arcgis.com/" rel="noreferrer">
                NIFC WFIGS Interagency Fire Perimeters
              </a>{' '}
              (public domain).
            </li>
            <li>
              Map tiles:{' '}
              <a href="https://openfreemap.org/" rel="noreferrer">
                OpenFreeMap
              </a>
              , ©{' '}
              <a href="https://www.openmaptiles.org/" rel="noreferrer">
                OpenMapTiles
              </a>
              , data ©{' '}
              <a href="https://www.openstreetmap.org/copyright" rel="noreferrer">
                OpenStreetMap contributors
              </a>
              .
            </li>
          </ul>
        </div>
      </div>
      <div className="ps-container ps-footer__legal">
        <span>{test ? `${TEST_NETWORK} · test USDC only` : isSolana() ? 'Built on Solana · Parasol escrow program' : 'Built on Stellar · Trustless Work escrows'}</span>
      </div>
    </footer>
  );
}
