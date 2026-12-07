// Client-safe helpers for demo requests of the test view (D36). No keys, no Node APIs.
import type { ApiResult } from './requests-api';

/** True when a request-detail answer is a demo request. */
export function isDemoDetail(res: ApiResult): boolean {
  return res.status === 200 && (res.body as { request?: { demo?: boolean } }).request?.demo === true;
}
