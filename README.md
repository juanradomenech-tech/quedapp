# QuedApp · Fase 1 (web / PWA)

La nueva, sencilla e intuitiva forma de quedar con amig@s.

```
quedapp/
├─ packages/core/        Lógica de negocio pura (Matches, permisos, estados). La reutilizará la app móvil.
├─ apps/web/             Web mobile-first instalable (Vite + React + TypeScript + PWA)
└─ supabase/
   ├─ migrations/        Esquema, seguridad por filas (RLS), funciones y cierre automático
   └─ tests/             Pruebas de las reglas en un Postgres local
```

## Qué hace

- **Registro con el móvil**: código SMS de 6 dígitos (Supabase Auth + Twilio). Después solo se pide el nombre.
- **Mis QuedApp's**: próximas, por decidir y pasadas. Contadores de invitados, aceptan y rechazan. El nombre aparece en rojo si la inscripción ya cerró, y la tarjeta en gris si el evento pasó.
- **QuedApp en una sola pantalla**: nombre, lugar (con autocompletado de Google Places), invitados y fecha de cierre, un calendario que se desliza de mes con selector de hora, las fechas propuestas ordenadas por Matches (al tocar una se ve quién coincide) y la lista de QuedApper's.
- **Match definitivo**: el servidor lo fija cada 15 minutos al pasar la fecha de cierre (gana la fecha con más Matches y, si hay empate, la más temprana). El organizador también puede fijarlo a mano o volver a decidirlo por votos.
- **Chat en tiempo real**: quien rechaza no tiene acceso hasta que acepta. Pasado el evento queda en solo lectura y desaparece al día siguiente.
- **Invitar**: a personas con las que ya has quedado, por número de móvil, desde la agenda (en móviles Android con Chrome) o con un enlace. A quien aún no usa QuedApp se le envía el enlace por WhatsApp o SMS y, al registrarse, entra directo a la QuedApp.
- **Seguridad**: todas las reglas se aplican también en la base de datos, no solo en la pantalla. Los teléfonos nunca se muestran a otras personas.

## Puesta en marcha (unos 30 minutos)

### 1. Supabase
1. Crea un proyecto en [supabase.com](https://supabase.com) (región `eu-west`, por ejemplo Frankfurt o París).
2. **SQL Editor** → ejecuta, en este orden, `supabase/migrations/20261130000001_schema.sql` y `20261130000002_cron.sql`.
   Si falla el segundo, activa antes la extensión **pg_cron** en *Database → Extensions*.
   (Con la CLI: `supabase link` + `supabase db push`.)
3. **Authentication → Providers → Phone**: actívalo, elige **Twilio** y pega *Account SID*, *Auth Token* y *Message Service SID*.
   Plantilla del SMS: `Tu código de QuedApp es {{ .Code }}`.
   Para probar sin gastar SMS, añade **test phone numbers** (número y código fijo) en esa misma pantalla.
4. **Project Settings → API**: copia la *Project URL* y la *anon public key*.

### 2. Twilio
Crea una cuenta, compra un número o un *Messaging Service* con remitente alfanumérico «QuedApp» (permitido en España) y recarga saldo.

### 3. Google Maps (opcional; sin clave el lugar es texto libre con enlace a Maps)
En Google Cloud, activa **Maps JavaScript API**, **Places API** y **Geocoding API**. Crea una clave restringida a tu dominio (referentes HTTP) y a esas APIs.

### 4. Web
```bash
npm install
cp apps/web/.env.example apps/web/.env.local   # pega aquí las claves
npm run dev                                    # http://localhost:5173
```

### 5. Publicar
**GitHub Pages (configurado):** cada `git push` a `main` ejecuta `.github/workflows/deploy.yml`, pasa las pruebas, compila y publica en `https://quedapp.juanradomenech.com/<ruta secreta>/`. La ruta está en el secreto `QUEDAPP_PATH` del repositorio (no aparece en el código) y la portada del subdominio muestra «Próximamente» sin indexar. Para el lanzamiento basta con publicar en la raíz.

Alternativa — En Vercel o Netlify: importa el repositorio, con *Root directory* `apps/web`, comando de build `npm run build`, carpeta de salida `dist`, y añade las variables `VITE_*`.
Ya están incluidos `vercel.json` y `public/_redirects` para que las rutas funcionen.
Después añade tu dominio en Google Cloud (restricción de la clave).

## Comprobaciones
```bash
npm test                         # reglas de negocio (14 pruebas)
npm run typecheck && npm run build
bash supabase/tests/run_local.sh # migraciones + RLS en un Postgres local (28 comprobaciones); necesita Postgres 15+
```

## Decisiones técnicas
- **Lógica en dos sitios, con las mismas reglas**: `packages/core` para la interfaz (y la futura app) y SQL/RLS como fuente de verdad. Si cambias una regla, cámbiala en ambos y en sus pruebas.
- **Zona horaria**: «hoy» se calcula en `Europe/Madrid` (`RULES.timeZone` y `app_today()`).
- **Reglas configurables**: los días de gracia del chat están en `RULES.chatGraceDays` y en `chat_visible()`.
- **Escrituras sensibles** (fijar fecha, invitar, unirse por enlace, cierre) solo mediante funciones `security definer`. Los permisos por columna impiden, por ejemplo, escribir `final_date` directamente.
- **Fase 2**: Expo / React Native importando `@quedapp/core` y el mismo backend. Las rutas `/i/:token` servirán como *deep links*.

## Pendiente
- **Notificaciones push**: invitación, nueva propuesta, Match definitivo, mensaje nuevo y recordatorio antes del cierre. Requiere claves VAPID y una Edge Function.
- **Textos legales y RGPD**: política de privacidad y botón de «Borrar mi cuenta». Hoy el borrado se hace eliminando el usuario en *Authentication*; el resto de datos se borra en cascada.
- Foto de perfil y fotos en el chat.
- Pruebas de extremo a extremo contra un proyecto Supabase real.
