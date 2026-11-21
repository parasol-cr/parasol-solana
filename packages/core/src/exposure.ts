// Buyer exposure rules (D24, SPEC §5 and §14). L0 runs from the test network on:
// the limit is capped at the declared value, and one wallet cannot stack protections
// on the same template and location beyond that value. L1 attestation comes later (SPEC §14).
import { haversineM, type LonLat } from './geo.js';

export type ExposureKind = 'home' | 'farm' | 'business';
export const EXPOSURE_KINDS: readonly ExposureKind[] = ['home', 'farm', 'business'];

/** Radius within which one wallet's protections on the same template count as the same asset. */
export const SAME_LOCATION_RADIUS_M = 100;

export type Exposure = { kind: ExposureKind; declaredValue: bigint }; // USDC base units

export type ExposureRequest = {
  templateId: string;
  point: LonLat; // [lon, lat]
  limit: bigint; // USDC base units
  exposure: Exposure;
};

/** An active request or protection held by the same wallet. */
export type ActiveLimit = { templateId: string; point: LonLat; limit: bigint };

/**
 * Throws if the request breaks the L0 exposure rules.
 * `activeSameWallet` must hold only the requesting wallet's open requests and active protections.
 */
export function validateExposure(req: ExposureRequest, activeSameWallet: readonly ActiveLimit[]): void {
  const { kind, declaredValue } = req.exposure;
  if (!EXPOSURE_KINDS.includes(kind)) throw new Error(`unknown exposure kind ${String(kind)}`);
  if (declaredValue <= 0n) throw new Error('declared value must be positive');
  if (req.limit <= 0n) throw new Error('limit must be positive');
  if (req.limit > declaredValue) throw new Error('limit above the declared value of the exposed asset');

  const stacked = activeSameWallet
    .filter((a) => a.templateId === req.templateId && haversineM(a.point, req.point) <= SAME_LOCATION_RADIUS_M)
    .reduce((sum, a) => sum + a.limit, 0n);
  if (stacked + req.limit > declaredValue) {
    throw new Error(`this wallet's protections on this asset would exceed its declared value`);
  }
}
