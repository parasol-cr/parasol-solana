// What the request form shows for each template before the buyer submits (SPEC §4, §9 screen 2).
// Only wildfire.perimeter is open for requests in this ticket (E1-S1); rain and quake come later.
import { WILDFIRE_DEFAULTS } from '@parasol/core';

export type RequestTemplate = {
  id: string;
  version: number;
  label: string;
  question: string;
  basisRisk: string;
  source: string;
  params: Record<string, number>;
};

export const REQUEST_TEMPLATES: Readonly<Record<string, RequestTemplate>> = {
  'wildfire.perimeter': {
    id: 'wildfire.perimeter',
    version: 1,
    label: 'Wildfire (official fire perimeter)',
    question:
      `Does an official fire perimeter, for a fire that starts during the term, of at least ${WILDFIRE_DEFAULTS.minAcres} acres ` +
      `and ignited at least ${WILDFIRE_DEFAULTS.minIgnitionDistanceM.toLocaleString('en-US')} m from your point, reach within ` +
      `${WILDFIRE_DEFAULTS.radiusM} m of your point?`,
    basisRisk:
      'This pays on the public fire perimeter, not on your loss. A fire can damage your property without its official ' +
      'perimeter reaching the circle around your point, and then nothing is paid. The perimeter can also reach the circle ' +
      'without damaging your property, and then the full limit is paid anyway.',
    source: 'WFIGS Interagency Fire Perimeters (NIFC, public domain)',
    params: { ...WILDFIRE_DEFAULTS },
  },
};
