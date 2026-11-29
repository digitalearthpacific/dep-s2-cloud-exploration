/**
 * STAC point search and daily de-duplication for Sentinel-2 (Earth Search)
 * and Landsat Collection 2 L2 (Planetary Computer).
 */
import { postJson } from './fetch-json.js';

const SOURCES = {
  s2: {
    searchUrl: 'https://earth-search.aws.element84.com/v1/search',
    collection: 'sentinel-2-l2a',
    fields: {
      include: [
        'id', 'bbox', 'geometry', 'properties.datetime', 'properties.eo:cloud_cover',
        'properties.proj:epsg', 'properties.s2:processing_baseline', 'properties.s2:sequence',
        'properties.created', 'assets.scl', 'assets.red', 'assets.green', 'assets.blue', 'assets.nir',
      ],
      exclude: ['links', 'stac_extensions', 'stac_version'],
    },
  },
  ls: {
    searchUrl: 'https://planetarycomputer.microsoft.com/api/stac/v1/search',
    collection: 'landsat-c2-l2',
    fields: {
      include: [
        'id', 'bbox', 'properties.datetime', 'properties.eo:cloud_cover',
        'properties.proj:epsg', 'properties.proj:code', 'properties.proj:transform', 'properties.landsat:collection_category',
        'properties.created', 'assets.qa_pixel.href', 'assets.red.href', 'assets.green.href', 'assets.blue.href',
      ],
      exclude: ['links', 'stac_extensions', 'stac_version'],
    },
  },
};

export async function searchScenes({ lon, lat, year, sensor = 's2', signal, onProgress }) {
  const src = SOURCES[sensor];
  let body = {
    collections: [src.collection],
    intersects: { type: 'Point', coordinates: [lon, lat] },
    datetime: `${year}-01-01T00:00:00Z/${year}-12-31T23:59:59Z`,
    limit: 100,
    ...(src.fields ? { fields: src.fields } : {}),
  };

  const items = [];
  while (body) {
    const fc = await postJson(src.searchUrl, body, { signal });
    items.push(...fc.features);
    onProgress?.(items.length);
    const next = fc.links?.find((l) => l.rel === 'next');
    body = next?.body ?? null;
  }

  return items;
}

/** Signed distance (degrees, approx) from point to nearest bbox edge; larger = better contained. */
function margin(item, lon, lat) {
  const [w, s, e, n] = item.bbox;
  return Math.min(lon - w, e - lon, lat - s, n - lat);
}

/** One item per solar day: for Landsat prefer T1 over T2, then best-contained, then newest processing. */
export function dedupeByDay(items, lon, lat, sensor = 's2') {
  const byDay = new Map();
  for (const it of items) {
    const day = it.properties.datetime.slice(0, 10);
    const cur = byDay.get(day);
    if (!cur) { byDay.set(day, it); continue; }
    if (sensor === 'ls') {
      const itT1 = it.properties['landsat:collection_category'] === 'T1';
      const curT1 = cur.properties['landsat:collection_category'] === 'T1';
      if (itT1 !== curT1) {
        if (itT1) byDay.set(day, it);
        continue;
      }
    }
    const dm = margin(it, lon, lat) - margin(cur, lon, lat);
    const better = dm > 1e-3 || (Math.abs(dm) <= 1e-3 && (it.properties.created ?? '') > (cur.properties.created ?? ''));
    if (better) byDay.set(day, it);
  }
  return [...byDay.values()].sort((a, b) => a.properties.datetime.localeCompare(b.properties.datetime));
}
