import { placeName } from '../lib/places';

/** A point shown by its place name when known, with the coordinates in the tooltip; otherwise the coordinates. */
export function Place({ lat, lon, className }: { lat: string | number; lon: string | number; className?: string }) {
  const coords = `${lat}, ${lon}`;
  const name = placeName(lat, lon);
  if (!name) return <span className={className}>{coords}</span>;
  return (
    <span className={className} title={coords}>
      {name}
      <span className="sr-only"> ({coords})</span>
    </span>
  );
}
