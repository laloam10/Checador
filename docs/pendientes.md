# Pendientes

Actualizado el 2026-12-17. El código de producción (`main`) está al día con `pruebas`; WhatsApp sigue sin conectar a Meta en ningún ambiente. Detalle técnico: `docs/estado-supabase.md`, `docs/plan-app-movil.md` y
`docs/publicacion.md`.

## Bloquea producción

- [x] **Aviso del inicio del cobro a los clientes** (enviado el 2 de diciembre de 2026, 30 días antes del 1 de
      enero; términos 5.5 y 6.6): `avisar_cambio_a_clientes('precio', '2027-01-01', …)` a 1 empresa; queda en el panel
      hasta el 1 de enero. Entrega confirmada (estado `enviado`, 2026-12-09).
- [x] **Cobro encendido en producción** el 2026-12-29 por la noche (hora del centro) con `activar_cobro(17)` (antes `activar_cobro(16)`
      dejaba la prueba el 14 de enero a las 18:08, unas horas antes de lo prometido; se corrigió con
      `desactivar_cobro()` + `activar_cobro(17)`). La prueba termina el 15 de enero a las 18:20, hora del centro, después
      de lo que prometen el aviso del 2 de diciembre y la cláusula 5.5 (14 días desde el 1 de enero). Con el primer cobro real, revisar en Stripe → Webhooks que la entrega salga con 200.
- [x] **Llaves heredadas de Supabase** (`anon`/`service_role` JWT) desactivadas en pruebas y producción (2026-12-17).
- [x] **Respaldo semanal fuera de Supabase** (art. 804): primera corrida completa el 2026-12-28
      (restauración probada y archivo cifrado en R2). Corre cada domingo desde el repo privado
      `checador-respaldos` (`docs/respaldos.md`).
- [ ] **Renovar el token de administración** `checador-migraciones-2` (vence ~2026-12-27).

- [x] **Supabase Pro y reactivar el proyecto de producción** (2026-11-27): la organización pasó a Pro y producción
      se restauró; `Verificar producción` pasó 40 de 40.
- [x] **Paso a producción** (2026-11-27): migraciones 18 a 38 aplicadas (39, licencia interna, el 2026-12-01) (verificación de seguridad sin hallazgos),
      `pruebas` → `main` publicado en checador.jemba.mx y `Verificar producción` 40 de 40. El cobro quedó **apagado**.
- [x] **Configurar en producción** Stripe en modo real (cobro apagado hasta `activar_cobro()`), avisos al teléfono,
      huella o rostro, plantilla del correo y llave de Google Maps (2026-11-28 a 2026-12-01).
- [ ] **Falta en producción:** WhatsApp (§1.9, cuando haya número real) y `LEGAL_PUBLICADO=1` (cuando apruebe el
      abogado). Probar en un teléfono los avisos de producción (la huella en iPhone ya se probó).
- [x] **Precios nuevos en Stripe modo real** (2026-12-02): `scripts/stripe-configurar.mjs --produccion` con una
      llave restringida temporal. Mensual: $180 fijo hasta 5 personas, luego $20, $18, $15 y $9 por persona; anual,
      10 meses. Mismas `lookup_key` (`checador_mensual`, `checador_anual`); ninguna suscripción que migrar.
- [x] **Manual 1.4 y hojas** (2026-12-02): capturas y texto con el diseño de renglones, sección 3.19 Suscripción y
      pago, ubicación al checar (3.7), preguntas frecuentes y glosario. Los PDF viven en `apps/web/public/manual/` y
      la app los sirve sin sesión en `/manual/*.pdf`, enlazados desde el pie del panel, Primeros pasos, Accesos y la
      ficha (WhatsApp): cada publicación de la app publica el manual. Si cambian pantallas o textos, volver a correr
      `docs/manual/fuente/capturas.cjs` (solo Supabase local) y `generar.cjs`.

## Términos del servicio (borradores en `apps/web/content/legal/`; ver `docs/legal/README.md`)

- [ ] **Plan C (decidido el 2026-12-29):** cobro encendido el 2026-12-29; el primer cargo cae el 15 de enero por la tarde (hay un cliente en prueba).
      Plazo al abogado: 8 de enero (mensaje enviado el 2026-12-29). Del 8 al 12 de enero
      se publican el aviso de privacidad y los términos como versión 1.0 (con o sin comentarios) y `LEGAL_PUBLICADO=1`,
      para que el propietario los acepte antes de su primer cargo. Freno: si el 12 de enero no están publicados,
      `desactivar_cobro()`. Lo que pida el abogado después va en la 1.1 con `avisar_cambio_a_clientes('terminos', …)`.
- [ ] **Revisión del abogado** del borrador (con sus notas al final) y llenar los datos entre corchetes: razón social,
      RFC, domicilio, correos de contacto y soporte, ciudad para tribunales y plazos.
      Nuevo desde el 2026-12-17: Cloudflare (R2) en la tabla de proveedores (términos 10.3, aviso de privacidad §4)
      por el respaldo semanal cifrado.
- [x] **Aceptación de los términos** (2026-11-28, migración `20261207000001`): casilla al crear la empresa y aviso
      en el panel para el propietario que no ha aceptado la versión vigente; se guardan fecha, cuenta, versiones, IP y
      navegador. Se activa al publicar (`LEGAL_PUBLICADO=1`).
- [x] **Conservación y avisos a clientes** (2026-11-28, migración `20261208000001`; `docs/cobro.md`, fase 4):
      12 meses de consulta y exportación desde la suspensión, con la fecha en el panel; correo 30 días antes del
      borrado; lista `empresas_por_borrar()`; y `avisar_cambio_a_clientes()` para cambios de precio o términos
      (correo a propietarios y aviso en el panel, con 30 días mínimos).
- [ ] **CFDI:** decisión del 2026-12-02: al principio Jemba factura a mano (términos 6.5: dentro de [3] días hábiles
      de cada pago; factura global para quien no dé sus datos) mientras elige un proveedor de facturación para
      integrarlo. La página de pago ya pide RFC, dirección y régimen fiscal, y quedan en el cliente de Stripe
      (`docs/cobro.md`, «Factura»). Falta con el contador: plazo, uso del CFDI y factura global.
- [ ] **Procedimiento de borrado o anonimización de una empresa** (términos 9.3). Sin prisa: el primer caso llega
      al menos 13 meses después de la primera cancelación en producción. Debe revisarse a mano cada caso
      (`empresas_por_borrar()`), y decidir con el abogado qué se anonimiza en lugar de borrarse.
- [ ] **Avisos de privacidad** (borradores en `docs/legal/`): el de Jemba para clientes y usuarios del panel, y el
      modelo que cada empresa completa y entrega a su personal (con versión simplificada). Revisión del abogado (notas
      al final de cada uno).
- [x] **En la app** (2026-11-28): `/terminos` y `/privacidad` (en pruebas como borrador; en producción no existen
      hasta publicar) y el enlace al aviso de privacidad de cada empresa en Configuración, visible para su personal en
      la app (Checar y Acuerdo) y como texto en el kiosco.
- [ ] **Publicar** cuando el abogado los apruebe: llenar los corchetes, cambiar a `Versión 1.0` y quitar "BORRADOR" del
      recuadro inicial de `apps/web/content/legal/*.md`, y poner `LEGAL_PUBLICADO=1` en Vercel (producción y pruebas).

## Del usuario (en pruebas)

- [ ] **Empresas de prueba sin tarjeta en checador-pruebas:** desde la fase 3 (2026-11-28), su prueba de 14 días
      termina hacia el 10 de diciembre; al día siguiente quedan en solo lectura y 7 días después se suspende el
      registro. Para seguir usándolas, registra la tarjeta de prueba 4242 en cada una.
- [ ] **Correos de Stripe por pago fallido:** en Stripe → Settings → Billing → Revenue recovery (o "Recuperación de
      ingresos"), activar los correos al cliente cuando falla un cobro o vence la tarjeta. Checador no envía esos
      correos; solo muestra el aviso en el panel.

- [x] **Cobro activado en pruebas** (2026-11-28): variables en Vercel, secreto `cobro`, destino de avisos con los
      eventos de suscripción. Probado: tarjeta 4242 registrada en prueba y avisos entregados a la app.

- [x] **Guía rápida publicada en jemba.mx** (2026-11-26; con precios y calculadora desde el 2026-11-27) con
      `docs/publicar/guia-rapida-checador.html`. Sus botones
      llevan a `checador.jemba.mx`, que no funciona hasta reactivar producción. Si cambia `/guia`, regenerarla con
      `node scripts/guia-html.mjs` (con la app corriendo) y volver a subirla.

- [ ] **WhatsApp con Meta** (`docs/publicacion.md` §1.9): app de Meta con número de prueba, secreto de servicio
      `whatsapp`, variables `WHATSAPP_*` en Vercel (Preview, rama `pruebas`) y webhook con
      `?x-vercel-protection-bypass=<secreto>` al final de la URL. Después Claude hace la primera prueba real y confirma
      la versión de la API de Meta (hoy `v24.0`, supuesta).
      **Oculto a los clientes desde el 2026-12-15** (`apps/web/lib/disponibilidad.ts`): para ofrecerlo, poner
      `WHATSAPP_DISPONIBLE=1` en Vercel; volver a mencionarlo en `app/entrar/page.tsx`, la descripción de
      `app/layout.tsx` y `scripts/imagen-compartir.mjs`; quitar el aviso «Próximamente» del manual (3.17 y cap. 6) y
      regenerar manual, guía (`scripts/guia-html.mjs`) e imagen; en jemba.mx, quitar el «próximamente» de la landing.
- [ ] **Forja**: instalar el bot desde una sesión de Claude Code en la computadora del usuario siguiendo
      `forja/README.md` (Remote Control no ofrece la carpeta a sesiones en la nube). Pasar a Claude la URL del bot para
      verificar el reenvío. No registrar el webhook de Forja en Meta ni guardar `WHATSAPP_VERIFY_TOKEN` en Forja.
- [x] **Recarga del kiosco con versión nueva en una tableta real** (2026-12-01): al publicar el rediseño del kiosco,
      la tableta se actualizó sola, sin recargarla a mano.
- [x] **Huella o rostro en iPhone** (2026-12-02, producción): app en la pantalla de inicio, Llavero de iCloud y Face ID;
      registro de la passkey, Salir con huella y desbloqueo sin código, también tras cerrar la app. Android probado el
      2026-11-25 en pruebas. Antes de ofrecerlo a clientes, el aviso de privacidad debe mencionar la llave pública y el
      tipo de dispositivo (`docs/publicacion.md` §1.12).
- [x] **Plantilla nueva del correo con el código** en pruebas y producción (2026-12-01): Magic Link y Confirm signup,
      idénticas a `supabase/templates/codigo.html`.
- [x] **Llave de Google para el mapa en ventana** (`docs/publicacion.md` §1.13; 2026-12-01): `checador-mapa`, solo Maps
      Embed API, restringida a los tres dominios, en Vercel (Production y Preview). Probada en pruebas: «ver en mapa»
      abre la ventana dentro de Checador.
- [ ] **Ubicación al checar en teléfonos reales** (Android y iPhone con Checador en la pantalla de inicio): permiso,
      precisión en interiores y que la checada se registre igual al negar el permiso.
- [ ] **Avisos en iPhone**: probar con Checador agregado a la pantalla de inicio (Android ya probado el 2026-11-20).
      El resultado decide si la fase 3 (app en tiendas) es urgente.
- [ ] **Número real de WhatsApp**: cuando exista, ponerlo en `docs/manual/fuente/hojas/whatsapp.html` y en el manual.

- [ ] **El aviso de cambio de precio se muestra también a empresas con licencia interna** (visto el 2026-12-29 en el
      panel de Jemba). No afecta a clientes; filtrar `licencia = 'interna'` al mostrar avisos de precio en el panel.

## Revisión legal (antes del primer cliente)

- [ ] Plantilla del acuerdo de registro (`apps/web/lib/acuerdo.ts`). Va en el Anexo C del Word para el abogado
      (2026-11-28). Al aplicar sus cambios, corregir también el doble punto cuando la dirección del centro termina en
      punto ("Guadalajara, Jal..") y subir `PLANTILLA_VERSION` una sola vez (cambiarla deja desactualizados los acuerdos
      firmados).
- [ ] Interpretación 11 (volver a entrar con PIN sin cambiar el acuerdo).
- [ ] **Interpretación 12 (ubicación al checar)** antes de activarla para un cliente: texto de la cláusula NOVENA,
      si basta el aviso de privacidad o hace falta un consentimiento separado, y el plazo de 90 días.
- [ ] **Interpretación 16 (rotación semanal):** texto de la cláusula TERCERA con rotación y si el recálculo de semanas
      pasadas al cambiar un horario o una rotación es aceptable (decide si urge el historial por fecha).
- [ ] Interpretaciones 8 y 9 de `packages/jornada/README.md` (checada y conformidad por WhatsApp). Si cambian, ajustar
      el manual (3.17 y capítulo 6) y la hoja de WhatsApp.
- [ ] Redacción del método "aplicación" en el acuerdo antes de publicar una app en tiendas (hoy dice "Aplicación
      web"); cambiarla deja desactualizados todos los acuerdos firmados.
- [ ] Aviso de privacidad: ubicación al checar (si el centro la activa; plazo de 90 días; Google recibe las coordenadas al abrir "ver en mapa"), llave pública de la passkey (huella o rostro), celular y Meta (WhatsApp), identificador del navegador y servicios de notificaciones
      (avisos), y Forja con su proveedor de IA (números no registrados).
- [ ] Contrato y términos de servicio.

## Limpieza de credenciales

- [x] Revocar los tokens de Cloudflare (`Checador`) y Resend (`checador-configuracion`) (2026-11-29).
- [x] Borrar en Supabase los tokens `checador-configuracion-2` y `checador-migraciones`, y del entorno de Claude los
      secretos de Cloudflare, Resend y Vercel (2026-11-29). Quedan solo `api.supabase.com` (`checador-migraciones-2`) y
      `api.stripe.com` (llave de prueba).
- [ ] Regenerar la licencia de Forja (quedó escrita en una conversación).

## Decisiones abiertas

- [ ] **"Novedades" para el empleador** (pospuesto el 2026-11-21): qué cambió en cada versión, visible en el panel.
      El aviso de versión nueva y Skew Protection ya están (`docs/publicacion.md` §2.5).

- [ ] **Historial de horarios por fecha** (anotado el 2026-12-17): hoy el horario, la rotación y la jornada pactada se
      guardan por persona sin fecha, así que cambiar un horario o una rotación, o reasignarlos a una persona,
      recalcula también sus semanas pasadas (reportes y exportaciones). Las conformidades sí guardan su resumen. El
      panel solo lo advierte y sugiere exportar antes (commit `2726318`). Solución: guardar cada asignación con fecha
      de inicio para que el cambio aplique de esa fecha en adelante. Toca la base (`trabajadores`, `_semana_de`,
      `sin_entrada_por_avisar`, triggers de jornada), el motor y la app (`configDeSemana`, `horarioEfectivo`,
      `datosLaborablesDe`), el acuerdo y la exportación. Hacerlo si un cliente cambia horarios seguido o si el abogado
      considera riesgoso recalcular semanas ya pagadas (interpretación 16, inciso e).
- [ ] Cuentas de Apple y Google Play: a nombre de una organización (Jemba) o personal (`docs/plan-app-movil.md`).
- [ ] Aviso de "turno abierto": requiere antes una forma de que la persona pida una corrección.
- [ ] Compartir las pantallas del trabajador entre la PWA y la app nativa, o duplicarlas.

## Antes del primer cliente (además de lo anterior)

- [ ] Desactivar las llaves heredadas (legacy) y configurar las restricciones de red en Supabase (ambos proyectos).
