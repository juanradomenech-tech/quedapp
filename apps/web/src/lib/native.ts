import { Capacitor, registerPlugin } from '@capacitor/core';

/** Integración con el iPhone (solo cuando la app corre como app nativa). */
export const isNative = Capacitor.isNativePlatform();

/** Dirección pública de la web (los enlaces de invitación deben abrirse fuera de la app). */
const WEB_URL = ((import.meta.env.VITE_WEB_URL as string) || '').replace(/\/?$/, '/');
export function webUrl(): string {
  return isNative && WEB_URL !== '/' ? WEB_URL : `${location.origin}${import.meta.env.BASE_URL}`;
}

/* ── Selector de contactos de iOS: no pide permiso; solo devuelve el contacto que elige la persona ── */
type Picked = { name: string; phones: string[] };
const ContactPicker = registerPlugin<{ pick(): Promise<{ cancelled?: boolean } & Partial<Picked>> }>('ContactPicker');
export const canPickContact = isNative;
export async function pickContact(): Promise<Picked | null> {
  const r = await ContactPicker.pick();
  if (r.cancelled || !r.phones?.length) return null;
  return { name: r.name ?? '', phones: r.phones };
}

/* ── Compartir con la hoja nativa ── */
export async function shareText(title: string, text: string, url: string): Promise<boolean> {
  if (isNative) {
    const { Share } = await import('@capacitor/share');
    try { await Share.share({ title, text, url, dialogTitle: title }); } catch { /* cancelado */ }
    return true;
  }
  if (navigator.share) { navigator.share({ title, text, url }).catch(() => {}); return true; }
  return false;
}

/* ── Ubicación ── */
export async function nativePosition(): Promise<{ lat: number; lng: number }> {
  const { Geolocation } = await import('@capacitor/geolocation');
  const perm = await Geolocation.checkPermissions().catch(() => null);
  if (perm?.location !== 'granted') {
    const req = await Geolocation.requestPermissions({ permissions: ['location'] }).catch(() => null);
    if (req?.location !== 'granted') throw new Error('Activa la ubicación para QuedApp en Ajustes del iPhone');
  }
  const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 10000 });
  return { lat: p.coords.latitude, lng: p.coords.longitude };
}

/* ── Arranque: barra de estado, splash y avisos ── */
export async function initNative(go: (path: string) => void) {
  if (!isNative) return;
  const [{ StatusBar, Style }, { SplashScreen }, { PushNotifications }, { App }] = await Promise.all([
    import('@capacitor/status-bar'), import('@capacitor/splash-screen'), import('@capacitor/push-notifications'), import('@capacitor/app'),
  ]);
  StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  SplashScreen.hide().catch(() => {});
  // Al tocar un aviso, abrir la pantalla correspondiente
  PushNotifications.addListener('pushNotificationActionPerformed', (a) => {
    const path = (a.notification.data as { path?: string } | undefined)?.path;
    if (path && path.startsWith('/')) go(path);
  });
  // Al volver a la app, borrar el número del icono
  App.addListener('appStateChange', ({ isActive }) => { if (isActive) PushNotifications.removeAllDeliveredNotifications().catch(() => {}); });
}

/**
 * Pide permiso de avisos (una vez, tras iniciar sesión) y guarda el identificador del iPhone.
 * `save` recibe el token de APNs.
 */
let regListener: { remove: () => Promise<void> } | null = null;
export async function registerPush(save: (token: string) => Promise<void>) {
  if (!isNative) return;
  const { PushNotifications } = await import('@capacitor/push-notifications');
  let perm = await PushNotifications.checkPermissions();
  if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await PushNotifications.requestPermissions();
  if (perm.receive !== 'granted') return;
  if (!regListener) regListener = await PushNotifications.addListener('registration', (t) => { save(t.value).catch(() => {}); });
  await PushNotifications.register();
}
