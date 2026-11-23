// What the request form shows for each template before the buyer submits (SPEC §4, §9 screen 2), and the
// units the buyer types in. The wording of the question, source and basis risk comes from @parasol/core's
// template metadata so the templates page, the request form and the detail pages say the same thing.
// Measured values and thresholds are integers in the template's unit (SPEC §1): rainfall in tenths of a
// millimetre, earthquake magnitude in tenths (70 = M7.0).
import { WILDFIRE_DEFAULTS, templateInfo, type ExposureKind, type TemplateId } from '@parasol/core';

/** How the buyer types the threshold: a decimal with `decimals` places, stored as an integer in `unit`. */
export type ThresholdSpec = {
  unit: 'tenths_mm' | 'magnitude_tenths';
  label: string;
  hint: string;
  /** Shown next to the input ("mm"), or before it ("M"). */
  suffix?: string;
  prefix?: string;
  /** One-sentence basis-risk example shown next to the threshold, when the template has one. */
  note?: string;
  decimals: 1;
  /** Default in the stored unit. */
  default: number;
  /** Allowed range in the stored unit, inclusive. */
  min: number;
  max: number;
};

/** One buyer-set integer parameter (e.g. radiusKm). */
export type ParamSpec = { name: string; label: string; hint: string; suffix: string; default: number; min: number; max: number };

export type RequestTemplate = {
  id: TemplateId;
  version: number;
  label: string;
  question: string;
  basisRisk: string;
  source: string;
  /** Fixed parameters stored with every request; buyer-set ones are merged in from `paramSpecs`. */
  params: Record<string, number>;
  /** Parameters the buyer chooses on the form; empty when every parameter is fixed. */
  paramSpecs: readonly ParamSpec[];
  /** Absent for templates whose comparator needs no threshold (wildfire: "intersects"). */
  threshold?: ThresholdSpec;
  /** What the form proposes as the exposed asset (D24); the buyer can change it. */
  defaultExposure: ExposureKind;
};

const sourceLine = (id: TemplateId) => {
  const s = templateInfo(id).source;
  return `${s.name} (${s.publisher}, ${s.licence})`;
};

export const RAIN_LIMITS = { windowHours: { min: 1, max: 720 }, thresholdTenths: { min: 1, max: 50_000 } } as const;
export const QUAKE_LIMITS = { radiusKm: { min: 1, max: 300 }, thresholdTenths: { min: 40, max: 95 } } as const;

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
    paramSpecs: [],
    defaultExposure: 'home',
  },
  'rain.rolling_max': {
    id: 'rain.rolling_max',
    version: 1,
    label: 'Heavy rainfall (rolling window)',
    question: templateInfo('rain.rolling_max').question,
    basisRisk: templateInfo('rain.rolling_max').basisRisk,
    source: sourceLine('rain.rolling_max'),
    params: {},
    paramSpecs: [
      {
        name: 'windowHours',
        label: 'Measurement window',
        hint: 'Rain is summed over every run of this many consecutive hours in the term.',
        suffix: 'hours',
        default: 72,
        ...RAIN_LIMITS.windowHours,
      },
    ],
    threshold: {
      unit: 'tenths_mm',
      label: 'Rainfall threshold',
      hint: 'The amount the selected data source must record during the measurement window. Millimetres, at most one decimal (e.g. 400.0).',
      suffix: 'mm',
      note: 'If a storm disrupts your operations but the recorded rainfall stays below the threshold, the trigger is not met.',
      decimals: 1,
      default: 4000,
      ...RAIN_LIMITS.thresholdTenths,
    },
    defaultExposure: 'farm',
  },
  'quake.magnitude_radius': {
    id: 'quake.magnitude_radius',
    version: 1,
    label: 'Earthquake (magnitude within a radius)',
    question: templateInfo('quake.magnitude_radius').question,
    basisRisk: templateInfo('quake.magnitude_radius').basisRisk,
    source: sourceLine('quake.magnitude_radius'),
    params: {},
    paramSpecs: [
      {
        name: 'radiusKm',
        label: 'Radius',
        hint: 'The epicentre must be within this distance of your point.',
        suffix: 'km',
        default: 50,
        ...QUAKE_LIMITS.radiusKm,
      },
    ],
    threshold: {
      unit: 'magnitude_tenths',
      label: 'Minimum magnitude',
      hint: 'Magnitude with at most one decimal (e.g. 7.0).',
      prefix: 'M',
      decimals: 1,
      default: 70,
      ...QUAKE_LIMITS.thresholdTenths,
    },
    defaultExposure: 'business',
  },
};

/**
 * Templates retired from the public catalog (E10-S1). New requests are rejected and they are
 * left out of public discovery (home, Templates, selector, market). Existing requests keep reading and resolving
 * under their original terms, so the template entry above, its evaluator and its fixtures stay.
 */
export const RETIRED_TEMPLATE_IDS: ReadonlySet<string> = new Set(['quake.magnitude_radius']);
export const isRetiredTemplate = (id: string): boolean => RETIRED_TEMPLATE_IDS.has(id);
/** The templates a buyer can open a new request on. */
export const OPEN_REQUEST_TEMPLATES: readonly RequestTemplate[] = Object.values(REQUEST_TEMPLATES).filter((t) => !isRetiredTemplate(t.id));

/** An integer in tenths as a one-decimal string: 4624 → "462.4", 70 → "7.0". */
export function tenthsText(v: number): string {
  const neg = v < 0;
  const a = Math.abs(v);
  return `${neg ? '-' : ''}${Math.floor(a / 10)}.${a % 10}`;
}

/** A measured value or threshold in the template's unit, for people: "462.4 mm", "M7.6". */
export function formatMeasured(templateId: string, value: number): string {
  if (templateId === 'rain.rolling_max') return `${tenthsText(value)} mm`;
  if (templateId === 'quake.magnitude_radius') return `M${tenthsText(value)}`;
  return String(value);
}

/** The buyer's chosen terms in one line, e.g. "≥ 400.0 mm in any 72 h window". Empty for fixed-parameter templates. */
export function termsLine(templateId: string, params: Record<string, number>, threshold?: number): string {
  if (threshold === undefined) return '';
  if (templateId === 'rain.rolling_max') return `≥ ${formatMeasured(templateId, threshold)} in any ${params.windowHours ?? '?'} h window`;
  if (templateId === 'quake.magnitude_radius') return `${formatMeasured(templateId, threshold)} or stronger within ${params.radiusKm ?? '?'} km`;
  return '';
}
