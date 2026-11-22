// Deterministic risk brief (SPEC §8): shown when there is no API key, no network, or the AI text fails the
// validator. Every number is copied from the facts JSON, so this text always passes `validateBrief`.
import type { NearbyClearing, QuakeFacts, RainFacts, RiskFacts, WildfireFacts } from '@parasol/resolver';

function clearing(c: NearbyClearing): string {
  if (c.count === 0) return 'No nearby requests on this template have cleared yet.';
  return `Clearing rates of nearby requests on this template: ${c.ratesDisplay.join(', ')}.`;
}

function wildfire(f: WildfireFacts): string {
  const head = `Public data (${f.source}, ${f.dataPeriod.start} to ${f.dataPeriod.end}):`;
  const n = f.nearestPerimeter;
  const about = n ? ` (${n.acres} acres${n.discovered ? `, discovered ${n.discovered}` : ''})` : '';
  const nearest = !n
    ? ' no fire perimeter in this data.'
    : n.distanceM === 0
      ? ` the point lies inside the ${n.fireName} fire perimeter${about}.`
      : ` the nearest fire perimeter is ${n.fireName}, ${n.distanceDisplay} from the point${about}.`;
  const within = ` Fires within ${f.firesWithin.radiusKm} km in this data: ${f.firesWithin.count}.`;
  return `${head}${nearest}${within} ${clearing(f.nearbyClearing)}`;
}

function rain(f: RainFacts): string {
  const head = `Public data (${f.source}, ${f.dataPeriod.start} to ${f.dataPeriod.end}):`;
  if (!f.largest) return `${head} no complete ${f.windowHours} h window, so no rainfall facts. ${clearing(f.nearbyClearing)}`;
  const partial = f.years.some((y) => !y.fullYear) ? ' (years only partly covered count too)' : '';
  const missing = f.missingHours > 0 ? ` Hours missing in the data: ${f.missingHours}.` : '';
  return `${head} the largest ${f.windowHours} h rainfall was ${f.largest.display}, in the window ending ${f.largest.windowEnd.slice(0, 10)}.`
    + ` The threshold of ${f.threshold.display} would have been reached in ${f.yearsReachedThreshold} of ${f.yearsWithData} calendar years with data${partial}.`
    + `${missing} ${clearing(f.nearbyClearing)}`;
}

function quake(f: QuakeFacts): string {
  const head = `Public data (${f.source}, ${f.dataPeriod.start} to ${f.dataPeriod.end}, events of ${f.catalogMinMagnitude.display} and above):`;
  const body = f.largest
    ? ` earthquakes within ${f.radiusKm} km: ${f.quakesWithinRadius}; at or above ${f.threshold.display}: ${f.quakesAtOrAboveThreshold}. The largest was ${f.largest.display} on ${f.largest.date}, ${f.largest.distanceKm} km from the point.`
    : ` no earthquake of ${f.catalogMinMagnitude.display} or above within ${f.radiusKm} km.`;
  return `${head}${body} ${clearing(f.nearbyClearing)}`;
}

export function templateBrief(facts: RiskFacts): string {
  switch (facts.templateId) {
    case 'wildfire.perimeter': return wildfire(facts);
    case 'rain.rolling_max': return rain(facts);
    case 'quake.magnitude_radius': return quake(facts);
  }
}
