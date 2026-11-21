// Plain-language metadata for the three v1 trigger templates (SPEC §4, §12; D20).
// Shared by the templates screen and the request form so the wording lives in one place.
// The basis-risk notes are drafts derived from VISION §7 and SPEC §4; final wording needs
// founder review (BACKLOG: "any basis-risk wording" is a human task).

export type TemplateId = 'wildfire.perimeter' | 'rain.rolling_max' | 'quake.magnitude_radius';

export type TemplateSource = {
  /** Dataset name as credited. */
  name: string;
  /** Who publishes it. */
  publisher: string;
  /** Licence of the data. */
  licence: string;
  /** Public landing page for the dataset. */
  url: string;
  /** Extra licence or attribution conditions to show next to the source (SPEC §12). */
  licenceNote?: string;
};

export type TemplateInfo = {
  id: TemplateId;
  /** Short human title. */
  title: string;
  /** The risk family it covers, in plain words. */
  risk: string;
  /** The yes/no question the trigger answers, in plain words. */
  question: string;
  /** Parameters the buyer sets, as named in SPEC §4. */
  parameters: readonly string[];
  source: TemplateSource;
  /** What the trigger can get wrong compared with the buyer's actual loss (VISION §7). */
  basisRisk: string;
  /** Why the buyer cannot move the measurement (SPEC §4, anti-manipulation rules). */
  manipulation: string;
};

export const TEMPLATE_INFO: readonly TemplateInfo[] = [
  {
    id: 'wildfire.perimeter',
    title: 'Wildfire perimeter',
    risk: 'Wildfire',
    question:
      'Does an official fire perimeter touch the circle around your point, for a fire that started during the term, burned at least the minimum area and started at least the minimum distance away from the point?',
    parameters: ['radiusM', 'minAcres', 'minIgnitionDistanceM'],
    source: {
      name: 'WFIGS Interagency Fire Perimeters',
      publisher: 'National Interagency Fire Center (NIFC) Open Data',
      licence: 'Public domain (US government)',
      url: 'https://data-nifc.opendata.arcgis.com/',
    },
    basisRisk:
      'It pays when the official perimeter touches the circle, whether or not your property burns. It does not pay if embers or smoke damage your property while the mapped perimeter stays outside the circle, if the fire is smaller than the minimum area, or if it started closer than the minimum distance.',
    manipulation:
      'Fires smaller than 100 acres or started within 2,000 m of the point do not count by default, and the term starts at least 14 days after the auction ends. A dispute can reject an outcome with evidence that the buyer set the fire.',
  },
  {
    id: 'rain.rolling_max',
    title: 'Heavy rainfall',
    risk: 'Floods and storms',
    question:
      'Does the rain that falls at your point over any window of the chosen number of hours (for example 72 hours) during the term reach the threshold?',
    parameters: ['windowHours', 'threshold'],
    source: {
      name: 'ERA5 hourly precipitation via Open-Meteo',
      publisher: 'Copernicus Climate Change Service (ERA5), served by Open-Meteo',
      licence: 'CC BY 4.0',
      url: 'https://open-meteo.com/en/docs/historical-weather-api',
      licenceNote:
        'Credit "Open-Meteo" and "Copernicus Climate Change Service (ERA5)". The free Open-Meteo API is for non-commercial use only.',
    },
    basisRisk:
      'It pays on modelled rainfall for a grid cell about 25 km wide, not on what fell on your property or on flood damage. A local storm can flood you without the cell reaching the threshold, and the cell can reach the threshold without any damage to you.',
    manipulation: 'Nobody can change regional rainfall, so the buyer cannot move the measurement.',
  },
  {
    id: 'quake.magnitude_radius',
    title: 'Earthquake magnitude',
    risk: 'Earthquakes',
    question:
      'Does an earthquake of at least the threshold magnitude happen with its epicentre within the chosen distance of your point during the term?',
    parameters: ['threshold', 'radiusKm'],
    source: {
      name: 'USGS earthquake catalog',
      publisher: 'United States Geological Survey (USGS)',
      licence: 'Public domain (US government)',
      url: 'https://earthquake.usgs.gov/earthquakes/search/',
    },
    basisRisk:
      'It pays on magnitude and epicentre distance, not on the shaking or damage at your property. A strong quake just outside the radius, or soft ground under your building, can cause damage without a payout; a qualifying quake can trigger a payout with no damage to you.',
    manipulation: 'Nobody can cause an earthquake, so the buyer cannot move the measurement.',
  },
];

/** Metadata for a v1 template; throws on an unknown id, like the registry (SPEC §4). */
export function templateInfo(id: string): TemplateInfo {
  const info = TEMPLATE_INFO.find((t) => t.id === id);
  if (!info) throw new Error(`unknown template ${id}`);
  return info;
}
