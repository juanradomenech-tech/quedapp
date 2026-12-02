import { isNative, nativePosition } from './native';
import { Loader } from '@googlemaps/js-api-loader';

const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
export const mapsEnabled = !!key;

let loading: Promise<typeof google> | null = null;
export function loadMaps(): Promise<typeof google> | null {
  if (!key) return null;
  loading ??= new Loader({ apiKey: key, version: 'weekly', language: 'es', region: 'ES', libraries: ['places', 'maps', 'marker', 'geocoding'] }).load();
  return loading;
}

export async function reverseGeocode(lat: number, lng: number): Promise<{ name: string; placeId: string | null }> {
  const g = await loadMaps();
  if (!g) return { name: `Mi ubicación (${lat.toFixed(4)}, ${lng.toFixed(4)})`, placeId: null };
  const { results } = await new g.maps.Geocoder().geocode({ location: { lat, lng } });
  const r = results[0];
  return { name: r?.formatted_address ?? `Mi ubicación (${lat.toFixed(4)}, ${lng.toFixed(4)})`, placeId: r?.place_id ?? null };
}

export async function currentPosition(): Promise<{ coords: { latitude: number; longitude: number } }> {
  if (isNative) { const p = await nativePosition(); return { coords: { latitude: p.lat, longitude: p.lng } }; }
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('Tu navegador no permite geolocalización'));
    navigator.geolocation.getCurrentPosition(res, () => rej(new Error('No se pudo obtener tu ubicación')), { timeout: 8000, enableHighAccuracy: true });
  });
}
