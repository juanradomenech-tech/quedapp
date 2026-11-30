import { useEffect, useRef, useState } from 'react';
import { mapsLink } from '../lib/format';
import { currentPosition, loadMaps, mapsEnabled, reverseGeocode } from '../lib/maps';
import { Icon, useToast } from './ui';

export interface PlaceValue { placeName: string | null; placeLat: number | null; placeLng: number | null; placeId: string | null }

/** Campo de ubicación: autocompletado de Google Places si hay clave; si no, texto libre. */
export function PlaceField({ value, onChange, onText }: { value: PlaceValue; onChange: (v: PlaceValue) => void; onText?: (t: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(value.placeName ?? '');
  const toast = useToast();
  const cb = useRef(onChange);
  cb.current = onChange;

  useEffect(() => { setText(value.placeName ?? ''); }, [value.placeName]);

  useEffect(() => {
    const p = loadMaps();
    if (!p || !ref.current) return;
    let listener: google.maps.MapsEventListener | undefined;
    p.then((g) => {
      if (!ref.current) return;
      const ac = new g.maps.places.Autocomplete(ref.current, { fields: ['name', 'formatted_address', 'geometry', 'place_id'], componentRestrictions: undefined });
      listener = ac.addListener('place_changed', () => {
        const pl = ac.getPlace();
        if (!pl.geometry?.location) return;
        const name = pl.name && pl.formatted_address && !pl.formatted_address.startsWith(pl.name) ? `${pl.name}, ${pl.formatted_address}` : pl.formatted_address ?? pl.name ?? '';
        setText(name);
        cb.current({ placeName: name, placeLat: pl.geometry.location.lat(), placeLng: pl.geometry.location.lng(), placeId: pl.place_id ?? null });
      });
    }).catch(() => {});
    return () => listener?.remove();
  }, []);

  const commitText = () => {
    if (text.trim() !== (value.placeName ?? '')) onChange({ placeName: text.trim() || null, placeLat: null, placeLng: null, placeId: null });
  };
  const useMine = async () => {
    try {
      const pos = await currentPosition();
      const { latitude: lat, longitude: lng } = pos.coords;
      const r = await reverseGeocode(lat, lng);
      setText(r.name);
      onChange({ placeName: r.name, placeLat: lat, placeLng: lng, placeId: r.placeId });
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo obtener tu ubicación'); }
  };

  return (
    <div className="kv"><Icon n="pin" />
      <input ref={ref} placeholder="¿Dónde quedamos?" value={text} autoComplete="off" aria-label="Ubicación"
        onChange={(e) => { setText(e.target.value); onText?.(e.target.value); }} onBlur={() => setTimeout(commitText, 200)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !mapsEnabled) { e.preventDefault(); commitText(); } }} />
      <button type="button" className="ib" onClick={useMine} aria-label="Usar mi ubicación"><Icon n="loc" /></button>
    </div>
  );
}

/** Mapa: Google Maps si hay clave y coordenadas; si no, enlace para abrirlo. */
export function MiniMap({ name, lat, lng }: { name: string; lat?: number | null; lng?: number | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const live = mapsEnabled && lat != null && lng != null;
  useEffect(() => {
    if (!live || !ref.current) return;
    loadMaps()!.then((g) => {
      if (!ref.current) return;
      const map = new g.maps.Map(ref.current, { center: { lat: lat!, lng: lng! }, zoom: 15, disableDefaultUI: true, gestureHandling: 'cooperative', clickableIcons: false });
      new g.maps.Marker({ position: { lat: lat!, lng: lng! }, map });
    }).catch(() => {});
  }, [live, lat, lng]);
  return (
    <>
      {live && <div className="gmap" ref={ref} aria-label={`Mapa de ${name}`} />}
      <a className="link small" href={mapsLink(name, lat, lng)} target="_blank" rel="noopener noreferrer">Abrir en Google Maps</a>
    </>
  );
}
