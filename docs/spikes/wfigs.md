# Spike E0-S3: WFIGS data for the Palisades scenario

Run on 2026-11-21 (UTC). Time spent: well under the 3 h time-box. Public data, no key.

## Answer in one paragraph

The WFIGS Interagency Fire Perimeters service publishes the January 2025 Palisades Fire as a single
polygon feature (IRWIN unique fire id `2025-CALFD-000738`, 23,448 acres, discovered
2025-01-07T18:30:00Z) with a 16-part MultiPolygon of 10,501 vertices (387 KB as GeoJSON). The perimeter
layer does **not** carry an ignition point (`attr_InitialLatitude/Longitude` are null), but the companion
WFIGS **Incident Locations** layer, from the same NIFC/IRWIN programme, publishes the incident's point of
origin as its point geometry: (−118.551123, 34.067783). Two identical queries returned byte-identical
payloads (same SHA-256). So everything `FirePerimeter` needs is available from WFIGS, with ignition coming
from a second query joined on the IRWIN id. This does not contradict SPEC §4/§12 (both layers are WFIGS),
but the adapter must make two calls and fail closed if the join finds no point.

## Services

| Layer | URL | Geometry | Item |
|---|---|---|---|
| Perimeters | `https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Interagency_Perimeters/FeatureServer/0` | polygon | `5e72b1699bf74eefb3f3aff6f4ba5511` |
| Incident locations | `https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations/FeatureServer/0` | point (point of origin) | `b4402f7887ca4ea9a6189443f220ef28` |

Both are owned by `NIFC_Authoritative`. The perimeter layer is a view; `maxRecordCount` is 2,000. There is no
fall-off rule: fires from previous years stay in `WFIGS_Interagency_Perimeters` (the `_Current` and
`_YearToDate` variants drop them, so they are not suitable for replay).

## Queries

Discovery by name (no geometry):

```
.../WFIGS_Interagency_Perimeters/FeatureServer/0/query
  ?where=poly_IncidentName LIKE '%PALISADES%'
  &outFields=OBJECTID,poly_IncidentName,poly_GISAcres,attr_FireDiscoveryDateTime,attr_UniqueFireIdentifier,attr_IrwinID,attr_InitialLatitude,attr_InitialLongitude
  &returnGeometry=false&f=json
```

Ten features match the name; only one is the 2025 Los Angeles fire (`2025-CALFD-000738`). Others are a
2019/2021 Palisades in LA (42 and 1,202 acres), several in Washington and Nevada. Selecting by name is
therefore unsafe; select by IRWIN unique fire id or by place and time.

Perimeter with geometry (the spike's hash test):

```
.../WFIGS_Interagency_Perimeters/FeatureServer/0/query
  ?where=attr_UniqueFireIdentifier='2025-CALFD-000738'
  &outFields=OBJECTID,poly_IncidentName,poly_GISAcres,poly_FeatureCategory,poly_DateCurrent,poly_PolygonDateTime,poly_IRWINID,attr_UniqueFireIdentifier,attr_IrwinID,attr_FireDiscoveryDateTime,attr_IncidentSize,attr_InitialLatitude,attr_InitialLongitude,GlobalID
  &returnGeometry=true&outSR=4326&f=geojson
```

Point of origin:

```
.../WFIGS_Incident_Locations/FeatureServer/0/query
  ?where=UniqueFireIdentifier='2025-CALFD-000738'
  &outFields=OBJECTID,IrwinID,UniqueFireIdentifier,IncidentName,FireDiscoveryDateTime,IncidentSize,InitialLatitude,InitialLongitude,ModifiedOnDateTime_dt
  &returnGeometry=true&outSR=4326&f=geojson
```

Place-and-time query used by the adapter's fixture (all wildfires discovered in the reference term whose
perimeter intersects a box around Pacific Palisades). It returns 5 fires: Franklin (Dec 2024, 4,090 acres),
Palisades, and three small ones (Harper, Broad, CALFD-000042):

```
.../WFIGS_Interagency_Perimeters/FeatureServer/0/query
  ?where=attr_IncidentTypeCategory='WF' AND attr_FireDiscoveryDateTime >= TIMESTAMP '2024-07-01 00:00:00'
         AND attr_FireDiscoveryDateTime < TIMESTAMP '2025-07-01 00:00:00'
  &geometry=-118.75,33.98,-118.40,34.16&geometryType=esriGeometryEnvelope&inSR=4326
  &spatialRel=esriSpatialRelIntersects&orderByFields=OBJECTID&outSR=4326&f=geojson
```

`TIMESTAMP` literals are interpreted in UTC by this hosted service.

## The Palisades feature

| Field | Value |
|---|---|
| Perimeter `OBJECTID` | 36398 (not stable across reloads; do not use as evidence id) |
| Perimeter `GlobalID` | `2a11c9e3-3295-4623-8c53-4e9a192ae0f3` |
| IRWIN id | `{A7EA5D21-F882-44B8-BF64-44AB11059DC1}` |
| Unique fire id | `2025-CALFD-000738` (evidence id used by the adapter) |
| Name | `PALISADES` (perimeter), `Palisades` (incident) |
| Discovery | `attr_FireDiscoveryDateTime` = 1736274600000 = **2025-01-07T18:30:00Z** |
| Acres | `poly_GISAcres` = **23,448** (`attr_IncidentSize` also 23,448) |
| Category | `Wildfire Daily Fire Perimeter`; `poly_PolygonDateTime` 2025-01-08T14:31:44Z; `poly_DateCurrent` 2025-01-21T23:43:48Z |
| Incident status | 100 % contained; ICS-209 final report 2025-02-01 |
| Geometry | GeoJSON `MultiPolygon`, 16 polygons, 1 ring each (no holes), 10,501 vertices, EPSG:4326, ~12 decimals |
| Payload size | 386,924 bytes (GeoJSON, selected fields) |

## Ignition / point of origin

- Not in the perimeter layer: `attr_InitialLatitude` and `attr_InitialLongitude` are null for this fire.
- Also null in the incident layer's `InitialLatitude/InitialLongitude` attributes.
- Published as the **point geometry** of the WFIGS Incident Locations feature (`OBJECTID` 433615):
  **lon −118.551123339829, lat 34.0677826402894** (EPSG:4326). The layer documents its attributes as
  describing the incident's point of origin (POO county, city, landowner, protecting unit), and the point
  lies in the Santa Monica Mountains above Pacific Palisades, inside the final perimeter, consistent with the
  reported origin.
- Join key: `attr_UniqueFireIdentifier` (perimeter) = `UniqueFireIdentifier` (location); IRWIN id also matches.
- Consequence for the adapter: a fire whose location cannot be joined has no ignition, so it cannot be
  evaluated against `minIgnitionDistanceM`; if it could otherwise trigger, the result is insufficient data.

## Reproducibility

| Query | Run 1 SHA-256 | Run 2 SHA-256 | Bytes |
|---|---|---|---|
| Perimeter by fire id (GeoJSON) | `03a8b7640db5c3977101c25cb6dd5d1f678c1da771ae40b4b96d94ccca3ba5bc` | same | 386,924 |
| Location by fire id (GeoJSON) | `711536bd8fe4655ef8b8651c563b4a829fd43a2d0acf62e749435d3d61bae271` | same | 505 |

Identical. What can change: the service is live (`Last-Modified`/`ETag` track edits to any fire in the
layer, here 2026-11-21 15:05 GMT), so a later correction of this perimeter, a different `outFields` list or
field order, or a different `outSR`/format would change the bytes. Hence the fixture stores the exact
response body with its SHA-256 and retrieval time, and outcomes are computed from the stored body, never
from a fresh query.

## Licence

The item's `licenseInfo` is a NIFC disclaimer (no liability, not a legal document, data are dynamic), not a
licence grant. Credits: US DOI Office of Wildland Fire (IRWIN), USDA Forest Service, NPS, FWS, BIA, BLM,
National Association of State Foresters, US Fire Administration, NWCG. US federal government data, treated
as public domain as SPEC §12 states; we credit NIFC/WFIGS and repeat the disclaimer's "not authoritative for
legal use" note in the evidence view.

## Notes for E4-S1

- Coverage: WFIGS states that data before 2021 is incomplete; the adapter should only claim coverage for
  the time interval and box it queried, and the data are only as complete as WFIGS at retrieval time.
- Acres: use `poly_GISAcres` (perimeter area), falling back to `attr_IncidentSize`; floor to whole acres.
- Evidence id: the unique fire id plus the perimeter `GlobalID`, not `OBJECTID`.
