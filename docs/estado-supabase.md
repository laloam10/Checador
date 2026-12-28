# Estado de la configuración en Supabase

Bitácora de lo aplicado en los proyectos en la nube. No contiene secretos.

| | `checador-pruebas` | `checador-produccion` |
|---|---|---|
| Project Ref | `iydppfmwuktjlgtvrdif` | `ajfplcfirscvxhrmqhhr` |
| Región / Postgres | us-east-1 / 17.11 | us-east-1 / 17.11 |
| Plan de la organización | **Pro** (desde el 2026-11-27; incluye los dos proyectos, con límite de gasto activado) | ídem |
| Estado del proyecto | ✅ activo (2026-11-18) | ✅ restaurado el 2026-11-27 (estuvo pausado desde el 2026-11-16); `Verificar producción`: 40 de 40 |
| Migraciones (10) | ✅ aplicadas por API | ✅ aplicadas por API |
| Migración 11: recordatorios de conformidad (`20261112000001`) | ✅ aplicada por API (2026-11-09); tareas de pg_cron creadas | ✅ aplicada por API (2026-11-10); tareas de pg_cron creadas |
| Migración 12: conformidad en el kiosco (`20261113000001`, requiere la 11) | ✅ aplicada por API (2026-11-09) | ✅ aplicada por API (2026-11-10) |
| Migración 13: protección del vínculo trabajador ↔ cuenta (`20261114000001`) | ✅ aplicada por API (2026-11-09); `verificar-seguridad.sql` sin hallazgos | ✅ aplicada por API (2026-11-10) |
| Asesor de Supabase tras las migraciones 11 a 15 | ✅ 20 avisos esperados (guía, 1.7) | ✅ 19 (no muestra el de contraseñas filtradas) |
| Migración 14: historial de bajas y `revertir_baja()` (`20261115000001`) | ✅ aplicada por API (2026-11-09); asesor: 20 avisos esperados | ✅ aplicada por API (2026-11-10) |
| Migración 15: indicador de conformidad en la base (`20261116000001`) | ✅ aplicada por API (2026-11-10); sin avisos nuevos | ✅ aplicada por API (2026-11-10); `verificar-seguridad.sql` sin hallazgos |
| Secretos de Vault para recordatorios (guía, sección 1.8) | ✅ llave `checador-recordatorios-pruebas`; envío de prueba aceptado por Resend (2026-11-10) | ✅ llave `checador-recordatorios-produccion` |
| Migración 16: revisar recordatorios cada hora (`20261117000001`) | ✅ aplicada por API (2026-11-10) | ✅ aplicada por API (2026-11-10) |
| Migración 17: días de descanso adicionales (`20261118000001`) | ✅ aplicada por API (2026-11-10) | ✅ aplicada por API (2026-11-10) |
| Migración 18: checada por WhatsApp (`20261119000001`) | ✅ aplicada por API (2026-11-11) | ✅ aplicada por API (2026-11-27) |
| Migración 19: código de activación de WhatsApp (`20261120000001`) | ✅ aplicada por API (2026-11-11) | ✅ aplicada por API (2026-11-27) |
| Migración 20: conformidad semanal por WhatsApp (`20261121000001`) | ✅ aplicada por API (2026-11-11) | ✅ aplicada por API (2026-11-27) |
| Migración 21: límite de reenvíos al asistente (`20261122000001`) | ✅ aplicada por API (2026-11-11) | ✅ aplicada por API (2026-11-27) |
| Migración 22: avisos por notificación (`20261123000001`) | ✅ aplicada por API (2026-11-19) | ✅ aplicada por API (2026-11-27) |
| Migración 23: bypass de Vercel en el disparador de avisos (`20261124000001`) | ✅ aplicada por API (2026-11-20) | ✅ aplicada por API (2026-11-27) |
| Migración 24: origen `app` en la bitácora (`20261125000001`) | ✅ aplicada por API (2026-11-20) | ✅ aplicada por API (2026-11-27) |
| Migración 25: horarios de trabajo (`20261126000001`) | ✅ aplicada por API (2026-11-21) | ✅ aplicada por API (2026-11-27) |
| Migración 26: Salir con bloqueo y PIN (`20261127000001`) | ✅ aplicada por API (2026-11-23) | ✅ aplicada por API (2026-11-27) |
| Migración 27: huella o rostro, passkeys (`20261128000001`) | ✅ aplicada por API (2026-11-23) | ✅ aplicada por API (2026-11-27) |
| Migración 28: ubicación al checar (`20261129000001`) | ✅ aplicada por API (2026-11-25) | ✅ aplicada por API (2026-11-27) |
| Migración 29: diseño de los correos (`20261130000001`) | ✅ aplicada por API (2026-11-25) | ✅ aplicada por API (2026-11-27) |
| Migración 30: suscripciones, fase 1 (`20261201000001`) | ✅ aplicada por API (2026-11-26) | ✅ aplicada por API (2026-11-27) |
| Migración 31: prueba de 14 días (`20261202000001`) | ✅ aplicada por API (2026-11-26) | ✅ aplicada por API (2026-11-27) |
| Migración 32: cobro con Stripe (`20261203000001`) | ✅ aplicada por API (2026-11-27) | ✅ aplicada por API (2026-11-27) |
| Migración 33: restricciones por falta de pago (`20261204000001`) | ✅ aplicada por API (2026-11-28) | ✅ aplicada por API (2026-11-27) |
| Migración 34: prueba terminada, solo lectura al día siguiente (`20261205000001`) | ✅ aplicada por API (2026-11-28) | ✅ aplicada por API (2026-11-27) |
| Migración 35: prueba terminada, suspensión a los 7 días (`20261206000001`) | ✅ aplicada por API (2026-11-28) | ✅ aplicada por API (2026-11-27) |
| Migración 36: aceptación de términos y aviso de privacidad de la empresa (`20261207000001`) | ✅ aplicada por API (2026-11-28) | ✅ aplicada por API (2026-11-27) |
| Migración 37: conservación de 12 meses, aviso de borrado y avisos de cambios (`20261208000001`) | ✅ aplicada por API (2026-11-28) | ✅ aplicada por API (2026-11-27) |
| Migración 38: interruptor del cobro (`20261209000001`) | ✅ aplicada por API (2026-11-27); cobro **encendido** (tiene suscripciones de Stripe) | ✅ aplicada por API (2026-11-27); cobro **apagado** |
| Migración 39: licencia interna para la empresa de Jemba (`20261210000001`) | ✅ aplicada por API (2026-12-01) | ✅ aplicada por API (2026-12-01); otorgada a la empresa de `hola@jemba.mx` (confirmado en el panel) |
| Migración 40: `hay_cobro()` para el alta de empresa (`20261211000001`) | ✅ aplicada por API (2026-12-01) | ✅ aplicada por API (2026-12-01) |
| Migración 41: `mis_semanas_por_revisar()` para Mis registros (`20261212000001`) | ✅ aplicada por API (2026-12-09) | ✅ aplicada por API (2026-12-09) |
| Avisos: secreto `avisos`, `checador_avisos_secreto` en Vault y `VAPID_*` en Vercel (guía, 1.10) | ✅ (2026-11-20), con `checador_vercel_bypass`; aviso real entregado en Android | ✅ 2026-12-01: llaves VAPID propias, secreto `avisos` y `checador_avisos_secreto`; la base reconoce el secreto y la app de producción responde 200 a la llamada de la base (sin bypass) |
| Huella o rostro: secreto `acceso` en la base y `ACCESO_SECRETO_SERVICIO` en Vercel (guía, 1.12) | ✅ (2026-11-23) | ✅ 2026-11-28 (la ruta responde 401 sin sesión, ya no 503); falta probar el desbloqueo en un teléfono |
| Secreto de servicio de WhatsApp (`configurar_secreto_servicio`) y variables `WHATSAPP_*` en Vercel | ⏳ pendiente | ⏳ pendiente |
| `verificar-seguridad.sql` | ✅ 0 hallazgos | ✅ 0 hallazgos |
| Asesor de Supabase | ✅ 16 avisos esperados (sección 1.7 de la guía) | ✅ 16 avisos esperados |
| Verificación externa (`verificar-despliegue.sh`, `SOLO_SUPABASE=1`) | ✅ sin fallas | ✅ sin fallas |
| SSL obligatorio | ✅ | ✅ |
| Auth: código de 6 dígitos, 15 min, confirmar correo, sin anónimos ni teléfono | ✅ | ✅ |
| SMTP propio (Resend, `smtp.resend.com:465`, remitente `Reloj Checador <no-responder@checador.jemba.mx>`) | ✅ llave `checador-smtp-pruebas` | ✅ llave `checador-smtp-produccion` |
| Plantillas en español con el código | ✅ diseño nuevo (`supabase/templates/codigo.html`) en Magic Link y Confirm signup, verificado el 2026-12-01 | ✅ ídem |
| Límite de correos de Auth | ✅ 60/hora | ✅ 60/hora |
| Prueba real de envío | ✅ entregado (Resend: `delivered`) | — |
| Site URL y URLs permitidas | ✅ `https://checador-pruebas.jemba.mx` (2026-11-29; se conserva `checador-pruebas.vercel.app` en las permitidas) | ✅ `https://checador.jemba.mx` |
| Llaves heredadas (legacy) desactivadas | ✅ 2026-12-17 (por la API; la `anon` vieja responde 401, la publishable sigue funcionando y la app se probó a mano) | ✅ 2026-12-17 (el JS publicado solo trae `sb_publishable_xdc3…`; `verificar-despliegue.sh` sin fallas) |
| Network restrictions | abierto (`0.0.0.0/0`, `::/0`) | abierto **a propósito**: el respaldo semanal corre en GitHub Actions, con IP variables (`docs/respaldos.md`). Protección: contraseña larga + SSL obligatorio |
| Respaldo semanal fuera de Supabase | — | ✅ 2026-12-28 primera corrida: restauración probada y archivo cifrado en R2; corre cada domingo (`docs/respaldos.md`) |
| Token de administración | `checador-migraciones-2` (desde el 2026-11-27, en el entorno de Claude); los anteriores están borrados | |

## Resuelto: producción sin base de datos (del 2026-11-16 al 2026-11-27)

La verificación semanal (`verificar-produccion.yml`, lunes 07:17 hora del centro) falló el 2026-11-16: la app
responde, pero `ajfplcfirscvxhrmqhhr.supabase.co` no acepta conexiones. El proyecto de pruebas sí responde.
Causa más probable: pausa por inactividad del plan gratuito. Se reactivará al pasar la organización a **Pro**.

Mientras siga así: nadie puede iniciar sesión ni checar en `checador.jemba.mx`, los recordatorios de conformidad
no se envían, y la verificación de cada lunes fallará. Los datos no se pierden por la pausa, pero en el plan
gratuito un proyecto pausado más de 90 días ya no se reactiva desde el panel (hay que restaurar un respaldo).

Al reactivar:
1. Pasar la organización a Pro y pulsar **Restore project** en el proyecto de producción.
2. Lanzar `Verificar producción` (Actions → Run workflow): deben pasar las 40 comprobaciones.
3. Revisar en `recordatorios_conformidad` que los envíos de las semanas pausadas no queden a medias.
4. Crear un token de administración nuevo para aplicar las migraciones 18–21 cuando WhatsApp pase a producción.

## Stripe en modo real (cuenta Jemba)

| Paso | Estado |
|---|---|
| Cuenta activada | ✅ 2026-11-28 |
| Producto, precios `checador_mensual` y `checador_anual`, IVA 16 % y portal (`stripe-configurar.mjs --produccion`) | ✅ 2026-11-28; tramos verificados contra `lib/precios.ts` |
| Llaves de configuración (`checador-configuracion-temporal`; `…k2Ip` era su versión regenerada) | ✅ borrada el 2026-11-28 (confirmar que no quede ninguna con `k2Ip`) |
| Secreto de servicio `cobro` en producción y `COBRO_SECRETO_SERVICIO` en Vercel | ✅ 2026-11-28 |
| Webhook a `https://checador.jemba.mx/api/stripe/webhook` y `STRIPE_WEBHOOK_SECRET` | ✅ 2026-11-28 (la ruta responde «Firma inválida» a un aviso falso: las tres variables activas) |
| Llave restringida de la app `checador-app-produccion` (`…MrGm`: clientes, sesiones de pago, portal y suscripciones; precios e IVA de lectura) en `STRIPE_SECRET_KEY` (Production) | ✅ 2026-11-28; sesión de pago y portal probados sin cobro (cliente temporal borrado) |
| Entorno de Claude: el secreto de `api.stripe.com` volvió a la llave de **prueba** (mismo sandbox que checador-pruebas); la llave real solo está en Vercel | ✅ 2026-11-28; `cobro.e2e.mjs` OK |
| Encender el cobro (`activar_cobro()`, tras avisar con 30 días y publicar los términos) | ⏳ |

## Aplicación (Vercel, equipo Checador · Pro)

- Proyecto `checador` (`prj_lYlK4rLpOFR3xU2i0bRWd7YIUaln`), Root Directory `apps/web`, Node.js 22.x, región `iad1`.
- **Producción:** https://checador.jemba.mx (rama `main`) → `checador-produccion`.
- **Pruebas:** https://checador-pruebas.jemba.mx (rama `pruebas`; también https://checador-pruebas.vercel.app) → `checador-pruebas`. Privada: pide iniciar sesión en Vercel.
- Demás vistas previas y desarrollo → `checador-pruebas`.
- Protección: **Standard Protection** desde el 2026-11-29 (antes `all_except_custom_domains`): todo pide iniciar sesión en Vercel salvo los dominios propios de producción, así que `checador-pruebas.jemba.mx` también está protegido.
- DNS: `CNAME checador → c072d25b9226339a.vercel-dns-016.com` y `CNAME checador-pruebas →` el mismo destino (2026-11-29), en Cloudflare, **sin proxy** (Vercel emite el certificado).
- `verificar-despliegue.sh` contra producción: **sin fallas** (la redirección HTTP→HTTPS se comprueba desde GitHub Actions).
- Verificación semanal: `.github/workflows/verificar-produccion.yml` (lunes).

## Correo (Resend + Cloudflare)

- Dominio de envío **`checador.jemba.mx`** verificado en Resend (región us-east-1), separado de `jemba.mx`.
- Registros creados en Cloudflare (sin proxy), sin modificar ningún registro existente de `jemba.mx`:
  `resend._domainkey.checador` (DKIM) · `send.checador` (MX y SPF) · `rsend.checador` (CNAME) · `_dmarc.checador` (`p=quarantine`).
- `_dmarc.jemba.mx` creado con `p=none` (monitoreo; no cambia la entrega). Endurecer a `p=quarantine` cuando todo el correo legítimo pase la autenticación.
- Plan gratuito de Resend: ~100 correos/día, compartidos entre los códigos de entrada y los recordatorios de los lunes (guía, sección 1.8).

## Tokens temporales que hay que revocar al terminar

| Token | Dónde | Hace falta todavía para |
|---|---|---|
| `checador-configuracion-2` y `checador-migraciones` | Supabase → Account → Access Tokens | ✅ borrados el 2026-11-29 |
| `checador-migraciones-2` | Supabase → Account → Access Tokens; en el entorno de Claude (`api.supabase.com`) | **Sí**: migraciones con `scripts/migrar-api.py`. Vence a los 30 días de su creación (~2026-12-27) |
| `Checador` (DNS · Editar · jemba.mx) | Cloudflare → My Profile → API Tokens | ✅ revocado el 2026-11-29 (la API lo rechaza); se usó por última vez para `checador-pruebas` |
| `checador-configuracion` (Full access) | Resend → API Keys | ✅ revocada el 2026-11-29 (la API la rechaza) |
| `checador-configuracion` | Vercel → Account Settings → Tokens | ✅ borrado el 2026-11-29 (había vencido el 13 de noviembre) |
