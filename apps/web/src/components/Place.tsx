import { useEffect, useRef, useState } from 'react';
import { mapsLink } from '../lib/format';
import { currentPosition, loadMaps, mapsEnabled, reverseGeocode } from '../lib/maps';
import { Icon, useToast } from './ui';

export interface PlaceValue {
  placeName: string | null; placeLat: number | null; placeLng: number | null; placeId: string | null;
  placePhone?: string | null; placeWebsite?: string | null; placeMapsUrl?: string | null;
}
const EMPTY_EXTRA = { placeLat: null, placeLng: null, placeId: null, placePhone: null, placeWebsite: null, placeMapsUrl: null };

type Suggestion = { id: string; main: string; secondary: string; prediction: google.maps.places.PlacePrediction };

/** Campo de ubicación. Con clave de Google usa Places API (New): sugerencias propias + ficha
 *  con teléfono, web y enlace de Maps para poder reservar. Sin clave, texto libre. */
export function PlaceField({ value, onChange, onText }: { value: PlaceValue; onChange: (v: PlaceValue) => void; onText?: (t: string) => void }) {
  const [text, setText] = useState(value.placeName ?? '');
  const [sugg, setSugg] = useState<Suggestion[]>([]);
  const toast = useToast();
  const token = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const timer = useRef<number>();
  const picking = useRef(false);

  useEffect(() => { setText(value.placeName ?? ''); }, [value.placeName]);

  const search = (q: string) => {
    clearTimeout(timer.current);
    if (!mapsEnabled || q.trim().length < 3) { setSugg([]); return; }
    timer.current = window.setTimeout(async () => {
      try {
        const g = await loadMaps()!;
        const { AutocompleteSuggestion, AutocompleteSessionToken } = (await g.maps.importLibrary('places')) as google.maps.PlacesLibrary;
        token.current ??= new AutocompleteSessionToken();
        const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: q, sessionToken: token.current, language: 'es', region: 'es',
        });
        setSugg(suggestions.filter((s) => s.placePrediction).slice(0, 5).map((s) => ({
          id: s.placePrediction!.placeId,
          main: s.placePrediction!.mainText?.text ?? s.placePrediction!.text.text,
          secondary: s.placePrediction!.secondaryText?.text ?? '',
          prediction: s.placePrediction!,
        })));
      } catch { setSugg([]); }
    }, 250);
  };

  const pick = async (s: Suggestion) => {
    picking.current = true;
    setSugg([]);
    try {
      const place = s.prediction.toPlace();
      await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location', 'internationalPhoneNumber', 'nationalPhoneNumber', 'websiteURI', 'googleMapsURI'] });
      token.current = null; // la sesión termina al pedir la ficha
      const name = [place.displayName, place.formattedAddress].filter(Boolean).join(', ');
      setText(name);
      onChange({
        placeName: name, placeLat: place.location?.lat() ?? null, placeLng: place.location?.lng() ?? null, placeId: place.id,
        placePhone: place.internationalPhoneNumber ?? place.nationalPhoneNumber ?? null,
        placeWebsite: place.websiteURI ?? null, placeMapsUrl: place.googleMapsURI ?? null,
      });
    } catch { toast('No se pudo cargar la ficha del sitio'); }
    finally { picking.current = false; }
  };

  const commitText = () => {
    if (picking.current) return;
    setSugg([]);
    if (text.trim() !== (value.placeName ?? '')) onChange({ placeName: text.trim() || null, ...EMPTY_EXTRA });
  };
  const useMine = async () => {
    try {
      const pos = await currentPosition();
      const { latitude: lat, longitude: lng } = pos.coords;
      const r = await reverseGeocode(lat, lng);
      setText(r.name);
      onChange({ ...EMPTY_EXTRA, placeName: r.name, placeLat: lat, placeLng: lng, placeId: r.placeId });
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo obtener tu ubicación'); }
  };

  return (
    <>
      <div className="kv"><Icon n="pin" />
        <input placeholder={mapsEnabled ? 'Busca el restaurante o sitio' : '¿Dónde quedamos?'} value={text} autoComplete="off" aria-label="Ubicación"
          aria-autocomplete="list" aria-expanded={sugg.length > 0}
          onChange={(e) => { setText(e.target.value); onText?.(e.target.value); search(e.target.value); }}
          onBlur={() => setTimeout(commitText, 250)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); if (sugg[0]) pick(sugg[0]); else commitText(); }
            if (e.key === 'Escape') setSugg([]);
          }} />
        <button type="button" className="ib" onClick={useMine} aria-label="Usar mi ubicación"><Icon n="loc" /></button>
      </div>
      {sugg.length > 0 && (
        <div className="sugg" role="listbox">
          {sugg.map((s) => (
            <button type="button" key={s.id} role="option" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)}>
              <strong>{s.main}</strong>{s.secondary && <span className="small muted" style={{ display: 'block' }}>{s.secondary}</span>}
            </button>
          ))}
          <span className="small muted" style={{ display: 'block', padding: '6px 12px' }}>Resultados de Google</span>
        </div>
      )}
    </>
  );
}

const telHref = (p: string) => 'tel:' + p.replace(/[^\d+]/g, '');

/** Sección "Reservar": teléfono, web y ficha de Google Maps del sitio. El organizador puede poner el teléfono a mano. */
export function Booking({ value, canEdit, onPhone }: { value: PlaceValue; canEdit: boolean; onPhone?: (phone: string | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState(value.placePhone ?? '');
  useEffect(() => setPhone(value.placePhone ?? ''), [value.placePhone]);
  if (!value.placeName) return null;
  const maps = value.placeMapsUrl || mapsLink(value.placeName, value.placeLat, value.placeLng);
  const save = () => { setEditing(false); const p = phone.trim() || null; if (p !== (value.placePhone ?? null)) onPhone?.(p); };

  return (
    <div className="booking">
      <span className="small muted" style={{ display: 'block', marginBottom: 8, fontWeight: 600 }}>Reservar</span>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        {value.placePhone && <a className="btn sm" href={telHref(value.placePhone)} style={{ textDecoration: 'none' }}><Icon n="phone" />Llamar · {value.placePhone}</a>}
        {value.placeWebsite && <a className="btn sm ghost" href={value.placeWebsite} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}><Icon n="link" />Web</a>}
        <a className="btn sm ghost" href={maps} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}><Icon n="pin" />Google Maps</a>
      </div>
      {!value.placePhone && !editing && (
        <p className="small muted" style={{ margin: '8px 0 0' }}>
          Sin teléfono del sitio.{canEdit && <> <button type="button" className="link" onClick={() => setEditing(true)}>Añadirlo</button></>}
        </p>
      )}
      {canEdit && value.placePhone && !editing && (
        <button type="button" className="link small" onClick={() => setEditing(true)}>Cambiar teléfono</button>
      )}
      {editing && (
        <div className="row" style={{ marginTop: 8 }}>
          <input className="field" type="tel" inputMode="tel" placeholder="Teléfono del restaurante" value={phone} autoFocus
            onChange={(e) => setPhone(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false); }} aria-label="Teléfono del sitio" />
          <button type="button" className="btn sm" onClick={save}>Guardar</button>
        </div>
      )}
      <p className="small muted" style={{ margin: '8px 0 0' }}>Si el sitio admite reservas online, en su ficha de Google Maps aparece «Reservar».</p>
    </div>
  );
}

/** Mapa: Google Maps si hay clave y coordenadas; si no, nada (el enlace está en «Reservar»). */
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
  return live ? <div className="gmap" ref={ref} aria-label={`Mapa de ${name}`} /> : null;
}
