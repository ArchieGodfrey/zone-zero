export interface Place {
  lat: number;
  lon: number;
  label: string;
}

const POSTCODES_API = 'https://api.postcodes.io';
const FULL_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
const OUTCODE = /^[A-Z]{1,2}\d[A-Z\d]?$/i;
const COORDS = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/;

interface PostcodeResult {
  latitude: number | null;
  longitude: number | null;
  postcode?: string;
  outcode?: string;
  name_1?: string;
}

/** Accepts a UK postcode or outcode, a UK place name, or "lat, lon". */
export async function geocode(query: string): Promise<Place> {
  const q = query.trim();
  const coords = COORDS.exec(q);
  if (coords) {
    const lat = Number(coords[1]);
    const lon = Number(coords[2]);
    if (Math.abs(lat) > 85 || Math.abs(lon) > 180) throw new Error('Coordinates are out of range');
    return { lat, lon, label: `${lat.toFixed(4)}, ${lon.toFixed(4)}` };
  }

  let result: PostcodeResult | undefined;
  let label: string | undefined;
  if (FULL_POSTCODE.test(q)) {
    result = await lookup<PostcodeResult>(`/postcodes/${encodeURIComponent(q)}`);
    label = result?.postcode;
  } else if (OUTCODE.test(q)) {
    result = await lookup<PostcodeResult>(`/outcodes/${encodeURIComponent(q)}`);
    label = result?.outcode;
  } else {
    result = (await lookup<PostcodeResult[]>(`/places?q=${encodeURIComponent(q)}&limit=1`))?.[0];
    label = result?.name_1;
  }
  if (result?.latitude == null || result.longitude == null) {
    throw new Error(`Couldn't find "${q}". Try a UK postcode, a UK town, or "lat, lon".`);
  }
  return { lat: result.latitude, lon: result.longitude, label: label ?? q };
}

async function lookup<T>(path: string): Promise<T | undefined> {
  const res = await fetch(`${POSTCODES_API}${path}`);
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`postcode lookup failed: ${res.status}`);
  return ((await res.json()) as { result: T }).result;
}
