# Guía de publicación segura

Cómo poner Checador en producción para un piloto con clientes reales, en **Supabase** (base de datos y acceso) y **Vercel** (aplicación web). Sigue los pasos en orden; cada uno dice cómo comprobar que quedó bien.

> **Antes de empezar.** Hay piezas que no son técnicas y que deben estar listas antes de dar acceso a un cliente: el aviso de privacidad, el contrato de servicio y la revisión legal de la plantilla del acuerdo. Ver la sección [7](#7-lo-legal-antes-del-piloto).

---

## 0. Qué vas a contratar y cuánto cuesta

| Servicio | Plan | Por qué no el gratuito | Costo aprox. |
|---|---|---|---|
| Supabase | **Pro** | El gratuito pausa el proyecto tras 1 semana sin actividad y no tiene respaldos diarios. Son registros que la ley obliga a conservar (art. 804). | desde 25 USD/mes |
| Vercel | **Pro** | El plan Hobby es solo para uso personal no comercial. | 20 USD/usuario/mes |
| Correo transaccional (SMTP) | Resend, Amazon SES, Brevo, Postmark… | **Obligatorio:** el correo integrado de Supabase solo entrega a los miembros del equipo del proyecto. Sin SMTP propio, ningún trabajador recibe su código. | 0–20 USD/mes según volumen |
| Dominio | p. ej. `checador.tuempresa.mx` | Dirección propia, profesional y con HTTPS. | ~15–40 USD/año |

**Total aproximado del piloto: 45–65 USD al mes.** Verifica los precios actuales en las páginas de cada servicio antes de contratar.

Crea **dos** proyectos de Supabase: `checador-produccion` y `checador-pruebas`. El de pruebas sirve para las vistas previas de Vercel y para ensayar migraciones y restauraciones sin tocar datos reales.

---

## 1. Supabase

### 1.1 Crear el proyecto

**Organización:** crea una exclusiva para el producto (p. ej. `Checador`) y súbela a **Pro**. No reutilices una organización que ya tenga otros proyectos: en Pro, **cada proyecto activo de la organización genera cargo de cómputo** (unos 10 USD/mes cada uno después del crédito incluido), y además mantienes separados la facturación y los accesos del producto.

Crea dos proyectos con esta configuración (pantalla *Create a new project*):

| Campo | Producción | Pruebas | Por qué |
|---|---|---|---|
| Project name | `checador-produccion` | `checador-pruebas` | |
| GitHub (optional) | **No conectar** | **No conectar** | Aplicaría migraciones de `main` a producción automáticamente, sin pasar antes por pruebas ni por la verificación de seguridad. |
| Database password | **Generate a password** y guárdala en tu gestor de contraseñas | igual (otra distinta) | Supabase no te la vuelve a mostrar. |
| Region | *Need a specific region?* → **East US (North Virginia)** `us-east-1` | la misma | Vercel ejecuta la app por omisión en `iad1`, la misma zona. |
| Enable Data API | ✅ Activado | ✅ | La app usa la API de Supabase. |
| Automatically expose new tables | ❌ **Desactivado** | ❌ | Recomendación de Supabase. Las migraciones otorgan permisos explícitos tabla por tabla (`…11…01_privilegios_explicitos.sql`); el CI prueba ambos modos. |
| Enable automatic RLS | ✅ Activado | ✅ | Red de seguridad extra: cualquier tabla nueva nace con RLS. Las migraciones ya lo activan. |
| Advanced configuration | Valores por omisión | igual | |

### 1.2 Aplicar las migraciones

Desde la carpeta del repositorio:

```bash
npx supabase login
npx supabase link --project-ref TU_PROJECT_REF
npx supabase db push
```

Aplica las 10 migraciones de `supabase/migrations/`. Las dos últimas dejan los privilegios al mínimo: el rol anónimo sin acceso, y los usuarios sin permiso de modificar o borrar la evidencia.

**Alternativa sin la CLI** (solo HTTPS, sin conexión directa a la base): `scripts/migrar-api.py`. Usa la API de administración con un token (sección 1.6), registra las migraciones en el mismo historial que la CLI y corre la verificación de seguridad:

```bash
SUPABASE_ACCESS_TOKEN=sbp_... python3 scripts/migrar-api.py TU_PROJECT_REF --verificar
```

> ⚠️ **No uses `npx supabase config push`.** Subiría la configuración local de `supabase/config.toml` (por ejemplo, `site_url = http://127.0.0.1:3000`) a producción. La configuración de Auth se hace en el dashboard (paso 1.4).

### 1.3 Verificar la seguridad de la base

En el dashboard: **SQL Editor** → pega el contenido de [`supabase/verificar-seguridad.sql`](../supabase/verificar-seguridad.sql) → **Run**.

✅ **Debe devolver cero filas.** Cada fila es un hallazgo que se debe corregir antes de seguir. Revisa:

- que todas las tablas tengan RLS;
- que el rol anónimo no tenga acceso a tablas ni funciones;
- que las funciones privilegiadas fijen `search_path`;
- que las tablas de evidencia sean de solo inserción;
- que los PINs no sean legibles;
- que ningún rol tenga `TRUNCATE`, que no está sujeto a RLS.

Repite este paso **después de cada migración nueva**.

### 1.4 Configurar Auth (Authentication en el dashboard)

**URL Configuration**
- **Site URL:** `https://checador.tuempresa.mx`
- **Redirect URLs:** solo `https://checador.tuempresa.mx/**`

**Sign In / Providers → Email**
- **Enable Email provider:** encendido.
- **Confirm email:** **ENCENDIDO** (es el valor por omisión, no lo apagues). El script del paso 4 lo comprueba.
- **Email OTP Expiration:** `900` segundos (15 minutos; la plantilla lo menciona).
- **Email OTP Length:** `6`. Ojo: los proyectos nuevos traen **8**.
- Proveedores sociales (Google, etc.): apagados. Checador no los usa.

> **Por qué importa "Confirm email":** Supabase permite registrarse con contraseña llamando a su API. Si la confirmación estuviera apagada, alguien podría crear una cuenta con el correo de un trabajador o de un administrador invitado sin demostrar que es suyo. La base de datos ya tiene una segunda defensa: `vincular_mi_cuenta()` solo vincula cuentas cuya sesión se inició **con un código enviado al correo** (claim `amr = otp`). Aun así, la confirmación debe quedar encendida.

**Emails → SMTP Settings** (obligatorio)
1. Crea una cuenta en tu proveedor de correo, verifica tu dominio (registros SPF, DKIM y DMARC en tu DNS) y obtén las credenciales SMTP.
2. En Supabase: **Enable Custom SMTP**, remitente `Checador <no-responder@tuempresa.mx>`, y los datos del proveedor.
3. La contraseña SMTP vive solo en Supabase y en tu gestor de contraseñas.

**Emails → Templates**

> Supabase **no permite cambiar las plantillas** en proyectos gratuitos que usan su correo integrado: primero configura el SMTP propio (o sube a Pro).

En **Magic Link** y en **Confirm signup**:
- **Asunto:** `Tu código para Checador`
- **Cuerpo:** el contenido de [`supabase/templates/codigo.html`](../supabase/templates/codigo.html). Debe incluir `{{ .Token }}`: si la plantilla solo trae el enlace, nadie podrá entrar desde la app instalada.

**Rate Limits**
- **Emails por hora:** al dar de alta a una empresa, cada trabajador pide un código el mismo día. Sube el límite a algo como **100–200/hora**, sin pasar el límite de tu proveedor SMTP.
- Deja los demás valores por omisión.

> **CAPTCHA: NO lo actives todavía.** La pantalla de entrada no envía el token de CAPTCHA: activarlo bloquearía todos los accesos. Está anotado como mejora para cuando haya más clientes (sección 6).

**Todo lo anterior, salvo el SMTP, se aplica con un comando** y cada valor se verifica después de guardarse:

```bash
SUPABASE_ACCESS_TOKEN=sbp_... python3 scripts/configurar-auth.py TU_PROJECT_REF --site-url https://checador.tuempresa.mx
```

(Añade `--sin-plantillas` mientras no haya SMTP propio.)

### 1.5 Base de datos (Project Settings → Database)

- **Enforce SSL on incoming connections:** encendido.
- **Network restrictions:** permite conexiones directas a la base solo desde tus IPs de administración. La app y el CI no las necesitan: usan la API. El respaldo semanal (`docs/respaldos.md`) **sí** se conecta directo desde GitHub Actions, cuyas IP cambian: por eso esta restricción se deja abierta y la base se protege con una contraseña larga y SSL obligatorio.
- **Llaves heredadas (Project Settings → API Keys):** desactiva las llaves *legacy* `anon` y `service_role` en formato JWT. Checador usa las llaves nuevas (*publishable*); la `service_role` heredada da acceso total y no caduca.

### 1.6 Token de administración (para automatizar la configuración)

Crea un token **con alcance** en *Account → Access Tokens*: tipo **Project**, solo los dos proyectos, preset **No access** y caducidad corta (no "Never"). Permisos mínimos:

| Categoría | Permiso | Nivel |
|---|---|---|
| Project | Project Settings (Supabase lo llama `project_admin_write`; lo exige la configuración de Auth) | Read-write |
| Project | Advisors · Logs | Read |
| Database | Database · Migrations · SSL Enforcement | Read-write |
| Application services | API Keys | Read |
| Application services | Auth Config | Read-write |

Todo lo demás en **None**, en especial: Backups (permite restaurar y sobrescribir la base), API Key Secrets, Database/Platform Webhooks (envían datos a terceros), Billing y Members. **Revócalo al terminar.**

### 1.7 Asesor de seguridad de Supabase

*Advisors → Security Advisor* reporta **20 avisos esperados**, que se aceptan a propósito:
- 1 informativo: `pines_trabajador` tiene RLS sin políticas, para que nadie pueda leer los PINs por la API.
- 18 de "función SECURITY DEFINER ejecutable por `authenticated`": son la API de la app (`crear_empresa`, `revertir_baja`, `vincular_mi_cuenta`, `verificar_cadena`, `asignar_pin`, `establecer_mi_pin`, `kiosco_identificar`, `kiosco_checar`, `kiosco_firmar_acuerdo`, `kiosco_semana`, `kiosco_conformidad`, `miembros_de_empresa`, `trabajadores_con_pin`), que validan por dentro quién las llama, y los auxiliares de RLS (`mi_rol`, `es_gestor`, `puede_consultar`, `soy_trabajador`, `trabajo_en`).
- 1 de "Leaked password protection disabled": compara contraseñas con filtraciones conocidas. Checador no usa contraseñas (todos entran con código por correo), y la función requiere el plan Pro.

**Cualquier otro aviso es nuevo y debe revisarse.** `verificar-seguridad.sql` contiene esa misma lista y marca como hallazgo cualquier función privilegiada ejecutable que no esté en ella.

### 1.8 Recordatorios de conformidad por correo

La migración `20261112000001_recordatorios_conformidad.sql` programa en **pg_cron** el envío cada lunes a las 16:00 UTC (10:00 en el centro de México), y `20261117000001` revisa **cada hora**, al minuto 20, lo que respondió Resend (pg_net guarda las respuestas solo unas horas). El correo sale desde la base con **pg_net**; la llave vive en **Supabase Vault**, nunca en la app ni en Vercel. **Sin los tres secretos de abajo no se envía nada.**

Qué se envía: un correo por persona con correo registrado que tenga semanas terminadas sin revisar (de las últimas 8) o semanas que objetó y que el empleador ya corrigió. Como máximo uno cada 6 días. Cada empresa puede apagarlos en el panel (**Objeciones → Recordatorios por correo**), donde también ve el resultado de cada envío.

**Correo de bienvenida** (`20261215000001_correo_bienvenida.sql`): con los mismos tres secretos, cada 5 minutos se manda al propietario de cada empresa creada en las últimas 24 horas un correo con los primeros pasos, el enlace a la guía rápida en PDF y cómo entrar al panel. Uno por empresa y propietario; si Resend lo rechaza, se reintenta hasta 3 veces. Queda en `correos_clientes` (tipo `bienvenida`) y la revisión de cada hora anota si se entregó:

```sql
select enviado_en, correo, estado, detalle from public.correos_clientes where tipo = 'bienvenida' order by id desc limit 10;
```

**Aviso de entradas sin checar** (`20261216000001_festivos_y_aviso_sin_entrada.sql`): opcional, lo activa cada empresa en *Configuración → Avisos* (apagado por omisión). Con los mismos tres secretos, cada 5 minutos se manda a los propietarios y administradores un correo con quien tiene horario y no ha checado entrada 15 minutos después de su hora (o al terminar la tolerancia). Una vez por persona y día; no sale en días de descanso obligatorio (art. 74 LFT), en el descanso de la persona, a quien no tiene horario fijo ni a empresas en solo lectura o suspendidas. Queda en `correos_clientes` (tipo `sin_entrada`) y en `avisos_sin_entrada`, que se borra a los 90 días:

```sql
select enviado_en, correo, estado, detalle from public.correos_clientes where tipo = 'sin_entrada' order by id desc limit 10;
```

**Reporte por correo** (`20261218000001_reporte_correo.sql`): opcional, en *Configuración → Avisos* (apagado por omisión). Semanal (lunes desde las 8:00 de la empresa, con la semana anterior) o mensual (día 1 desde las 8:00, con el mes anterior); si el programador falla, se reintenta hasta el tercer día y después se omite. Lleva lo que la base cuenta sin el motor de jornada (checadas, ajustes del empleador, quién no checó, festivos trabajados, semanas revisadas, objeciones y acuerdos pendientes) y un botón a `/panel/exportar` con el periodo: **las horas y horas extra no van en el correo**, las calcula la exportación. Con los mismos tres secretos; corre cada hora (minuto 7). «Enviarme uno de prueba» lo manda solo a quien lo pide, como máximo uno cada 10 minutos. Como viene apagado, la bienvenida lo menciona (`20261220000001_bienvenida_reporte.sql`) y el tablero lo sugiere al propietario y a los administradores una vez terminados los primeros pasos («Ahora no» la oculta en ese navegador). Queda en `correos_clientes` (tipo `reporte`) y en `reportes_correo` (uno por empresa y periodo):

```sql
select r.periodo, r.desde, r.hasta, r.enviado_en, e.razon_social from public.reportes_correo r
  join public.empresas e on e.id = r.empresa_id order by r.id desc limit 10;
```

1. **Llave de Resend solo para esto:** *API Keys → Create API Key*, permiso **Sending access**, dominio `checador.jemba.mx`. Una por proyecto: `checador-recordatorios-pruebas` y `checador-recordatorios-produccion`. No reutilices las llaves SMTP: si una se filtra, la revocas sin cortar los códigos de entrada.
2. **Secretos en cada proyecto:** *SQL Editor* → ejecuta con tus valores. La llave la escribes tú directamente ahí; no la pegues en chats ni en archivos.

   ```sql
   select vault.create_secret('re_...', 'checador_resend_llave');
   select vault.create_secret('https://checador.jemba.mx', 'checador_url_app');  -- pruebas: https://checador-pruebas.jemba.mx
   select vault.create_secret('Reloj Checador <no-responder@checador.jemba.mx>', 'checador_remitente');
   ```

   Para cambiar uno después: `select vault.update_secret(id, 'nuevo valor') from vault.secrets where name = 'checador_resend_llave';`
3. **Comprueba:**

   ```sql
   select jobname, schedule from cron.job where jobname like 'checador-%';      -- 2 tareas
   select name from vault.secrets where name like 'checador_%';                 -- 3 secretos
   ```

4. **Prueba solo en `checador-pruebas`** (envía correos reales a quien tenga semanas pendientes):

   ```sql
   select public.enviar_recordatorios_conformidad();
   -- espera un minuto (o deja que la revisión de cada hora lo haga sola)
   select public.revisar_envios_recordatorios();
   select enviado_en, correo, estado, detalle from public.recordatorios_conformidad order by id desc limit 10;
   ```

   `estado = 'enviado'` significa que Resend lo aceptó; en *Resend → Emails* ves si se entregó. En producción no lo corras a mano: espera al lunes.

**Límite de Resend:** el plan gratuito permite unos **100 correos al día**, y el lunes se suman a los códigos de entrada de ese día. Si un lunes hay más personas pendientes, Resend rechaza el lote completo: el panel muestra "no se pudo enviar" y se reintenta el lunes siguiente (con el mismo problema). Sube a un plan de pago **antes** de tener ~80 trabajadores con correo en total.

---

### 1.9 Checada por WhatsApp (opcional)

Un solo número de WhatsApp atiende a todas las empresas. Meta entrega cada mensaje a `/api/whatsapp/webhook`; la app
verifica la firma y registra con reglas fijas (sin IA). Si falta cualquier variable, el canal queda apagado (503).

1. **Meta** (developers.facebook.com): crea una app de tipo *Business*, agrega el producto **WhatsApp** y anota el
   *identificador del número de teléfono* y la *clave secreta de la app* (Configuración → Básica). Para producción crea
   un **usuario del sistema** con un token permanente con permiso `whatsapp_business_messaging` (el token temporal dura 24 h).
2. **Secreto de servicio**: genera uno (`openssl rand -hex 32`) y guárdalo en dos lugares:
   - Supabase → SQL Editor: `select public.configurar_secreto_servicio('whatsapp', '<secreto>');` (solo se guarda su huella SHA-256).
   - Vercel → variable `WHATSAPP_SECRETO_SERVICIO` (ámbito del entorno que corresponda).
3. **Vercel**: agrega además `WHATSAPP_VERIFY_TOKEN` (un texto que inventas), `WHATSAPP_APP_SECRET`, `WHATSAPP_TOKEN` y
   `WHATSAPP_PHONE_ID`. Opcional: `WHATSAPP_NUMERO` (el número de WhatsApp con código de país, solo dígitos; no es
   secreto) para que la ficha muestre el QR y el enlace de activación. Ninguna lleva prefijo `NEXT_PUBLIC_`. Vuelve a desplegar.
4. **Webhook en Meta** (WhatsApp → Configuración): URL `https://<dominio>/api/whatsapp/webhook`, el mismo token de
   verificación, y suscribe el campo **messages**. En el proyecto de pruebas, que está protegido por Vercel
   Authentication, Meta no puede mandar encabezados: agrega a la URL `?x-vercel-protection-bypass=<secreto>` (el mismo
   "Protection Bypass for Automation" de la sección 1.10).
5. **Prueba**: captura tu celular en la ficha de un trabajador de prueba, pulsa **Generar código de activación**, escribe
   ese código al número y sigue el flujo (código → Entrada). Hazlo en el proyecto de pruebas, nunca con datos de prueba
   en producción (la bitácora es inmutable).

La activación no usa el PIN del kiosco: un PIN es reutilizable y quedaría escrito en el chat. El código sirve una vez,
vence en 24 horas, se anula al quinto intento fallido y está atado al celular capturado.

**Conformidad semanal.** Cuando la persona checa y tiene semanas terminadas sin responder, el bot le ofrece
"Revisar semana": muestra los turnos y el total, y pide "Estoy conforme" o "No es correcto" (la objeción se escribe en
el siguiente mensaje). El bot **no puede escribir primero**: WhatsApp solo permite responder dentro de las 24 horas
siguientes al último mensaje de la persona, salvo con plantillas aprobadas y de pago, que no se usan. Por eso los
recordatorios de conformidad siguen saliendo por correo (1.8); quien solo usa WhatsApp y no checa, no recibe aviso.

**Asistente para quien no es trabajador (Forja, opcional).** Los mensajes de números que no están en ninguna ficha
(prospectos, curiosos) se reenvían a un bot de Forja publicado en tu Cloudflare; ese bot responde por su cuenta. Los
mensajes de trabajadores registrados **nunca** se reenvían: pueden ser una checada o una objeción.

La configuración del asistente (datos, reglas y base de conocimiento) y los pasos detallados están en
`forja/README.md`. En resumen:

1. Publica el bot con `npx forjabot` y configúrale el **mismo** número: `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN` y
   `WHATSAPP_APP_SECRET` iguales a los de Checador (Checador vuelve a firmar cada mensaje con ese secreto).
2. **No registres el webhook de Forja en Meta.** Meta solo entrega a una URL por app y debe seguir siendo la de
   Checador; si la cambias, se dejan de registrar las checadas.
3. En Vercel agrega `FORJA_WEBHOOK_URL=https://<tu-bot>.workers.dev/webhooks/whatsapp` y vuelve a desplegar. Sin esa
   variable, los números desconocidos reciben una respuesta fija.
4. Instrucciones mínimas para el bot (en el panel de Forja). Ajusta el texto, pero conserva las prohibiciones:
   - Eres el asistente de Checador, un sistema de registro electrónico de jornada para empresas en México.
   - Explica qué hace el producto y cómo pedir una demostración. No inventes precios ni funciones.
   - **No digas que Checador garantiza o certifica el cumplimiento de la ley**, ni des asesoría legal: sugiere
     consultar a un abogado laboralista.
   - No puedes registrar entradas ni salidas, ni consultar registros de nadie. Si alguien quiere checar y recibe
     esta respuesta, su empresa aún no capturó su celular: que lo pida a su empresa.
   - No pidas ni aceptes PIN, códigos de activación ni contraseñas.

Límites: 20 mensajes por hora por número y 300 por hora en total; al pasar el límite se avisa una vez y luego no se
responde. Si Forja no contesta en 8 segundos, la persona recibe la respuesta fija. De quien no es usuario solo se guarda
la huella del teléfono, un día. Además, fija un presupuesto mensual de IA en el panel de Forja.

Por qué un secreto de servicio: el webhook no tiene sesión de usuario y la app nunca usa la llave `service_role`. Las
funciones `whatsapp_*()` son las únicas ejecutables sin sesión y no hacen ni revelan nada sin ese secreto;
`verificar-seguridad.sql` comprueba que todas lo exijan. Para rotarlo, repite el paso 2 (primero la base, luego Vercel).

Antes de ofrecerlo a clientes: el aviso de privacidad debe mencionar el número de celular y la transmisión por WhatsApp
(Meta), y el acuerdo de registro incluye el método solo para quien tiene celular capturado (esos acuerdos quedan
"desactualizados" hasta que se firme la nueva versión).

### 1.10 Avisos por notificación (opcional)

La persona trabajadora puede activar avisos en su teléfono desde **Avisos** en su app: semana por revisar, acuerdo
por firmar y cambios de la empresa en sus registros. Usa Web Push: funciona en Android con Chrome y en iPhone solo si
Checador está en la pantalla de inicio (iOS 16.4 o posterior). Diseño y reglas: `docs/plan-app-movil.md`.

1. **Llaves VAPID** (una pareja por proyecto). En tu computadora:
   ```bash
   npx web-push generate-vapid-keys
   ```
   La pública no es secreta; la privada sí (no la pegues en chats ni la subas al repositorio).
2. **Secreto de servicio** (otro distinto al de WhatsApp):
   ```bash
   openssl rand -hex 32
   ```
   Guárdalo en tres lugares:
   - Supabase → SQL Editor: `select public.configurar_secreto_servicio('avisos', '<secreto>');`
   - Supabase → SQL Editor: `select vault.create_secret('<secreto>', 'checador_avisos_secreto');` (la base lo manda a la
     app al pedir el envío; usa también `checador_url_app` de la sección 1.8).
   - Vercel → `AVISOS_SECRETO_SERVICIO`.
3. **Vercel**: `VAPID_PUBLICA`, `VAPID_PRIVADA` y, opcional, `VAPID_CONTACTO` (un `mailto:` o una URL `https://` para que
   los servicios de Google y Apple puedan contactarte). Ninguna con prefijo `NEXT_PUBLIC_`. Vuelve a desplegar.
4. **Solo en el proyecto de pruebas** (`checador-pruebas.jemba.mx` es un despliegue de vista previa protegido por Vercel
   Authentication y rechaza con 401 la llamada de la base): en Vercel → **Settings → Deployment Protection →
   Protection Bypass for Automation**, genera un secreto y guárdalo en el Vault del proyecto de pruebas:
   `select vault.create_secret('<secreto de Vercel>', 'checador_vercel_bypass');`. La base lo manda en el encabezado
   `x-vercel-protection-bypass`. Producción (`checador.jemba.mx`, dominio propio) no lo necesita.
5. **Prueba**: entra como una persona trabajadora de prueba, abre **Avisos** y actívalos; luego, desde el panel,
   corrige uno de sus registros. El aviso llega en un máximo de 10 minutos si es de 09:00 a 19:59 en la zona del centro y
   no es día de descanso de esa persona. Hazlo en el proyecto de pruebas.

Cómo funciona: pg_cron revisa cada hora las semanas pendientes y, cada 10 minutos, si hay avisos para alguien con un
teléfono activado, llama a `/api/avisos/enviar` con el secreto. La app cifra y entrega cada aviso al servicio del
navegador (Google, Apple, Mozilla o Microsoft; ningún otro destino se acepta). Varios avisos del mismo tipo llegan como
uno. Lo que no se pudo entregar en 7 días se descarta. Sin la configuración, la página Avisos lo indica y nada se envía.

Antes de ofrecerlo a clientes: el aviso de privacidad debe mencionar que, si la persona activa los avisos, se guarda un
identificador de su navegador y que el aviso pasa por el servicio de notificaciones de Google, Apple, Mozilla o
Microsoft (el contenido va cifrado y no lleva horas ni datos de su jornada).

### 1.11 App instalada desde las tiendas (preparación)

Las rutas del trabajador ya aceptan el token de sesión de una app con Capacitor (ver `docs/plan-app-movil.md`, fase
2). En Vercel, cuando exista la app, agrega `APP_VERSION_MINIMA` (por ejemplo `1.0.0`): la app la consulta en
`/api/app/version` y pide actualizar si es más vieja. Sin la variable, el servidor acepta cualquier versión. No hay que
configurar nada más mientras no haya app publicada.

### 1.12 Volver a entrar con PIN, huella o rostro

En **Acceso**, la persona trabajadora elige qué pasa al tocar **Salir**: pedir el código del correo (como siempre),
volver a entrar con su PIN o con la huella o el rostro de su teléfono (passkeys). Con PIN o huella, Salir solo bloquea
la sesión de ese teléfono; la base de datos impide checar mientras está bloqueada. El primer acceso en cada teléfono
siempre es con el código del correo (interpretación 11 de `packages/jornada/README.md`). Migraciones 26 y 27.

- **PIN:** no necesita configuración.
- **Huella o rostro:** necesita un secreto de servicio (otro distinto a los de WhatsApp y avisos), porque la firma de la
  passkey la verifica el servidor de la app y la base solo acepta el desbloqueo si viene de ahí.
  1. Genera el secreto en Supabase → SQL Editor (funciona igual en Windows, Mac o Linux):
     `select encode(extensions.gen_random_bytes(32), 'hex');`
  2. Guárdalo en la base, en el mismo SQL Editor: `select public.configurar_secreto_servicio('acceso', '<secreto>');`
     (solo se guarda su huella SHA-256).
  3. Vercel → **Settings → Environment Variables** → `ACCESO_SECRETO_SERVICIO` con el mismo secreto (en pruebas:
     entorno Preview, rama `pruebas`). Sin prefijo `NEXT_PUBLIC_`. Vuelve a desplegar.
  4. No lo pegues en chats ni lo subas al repositorio. Para cambiarlo, repite 1 a 3.

  Sin el secreto, el botón de huella responde "no están disponibles por ahora" y el PIN sigue funcionando.

  Una passkey queda ligada al dominio donde se registró: una de `checador-pruebas.jemba.mx` no sirve en
  `checador.jemba.mx`. Si producción cambia de dominio, cada persona debe registrarla de nuevo.

Antes de ofrecerlo a clientes: el aviso de privacidad debe decir que, si la persona registra su huella o rostro, se
guarda una llave pública y el tipo de dispositivo, y que la huella o el rostro nunca salen de su teléfono.

### 1.13 Mapa de la ubicación al checar (opcional)

Si un centro activa la ubicación al checar (Centros → Ubicación al checar; migración 28), la bitácora del panel y
**Mis registros** muestran "en el centro" o "fuera del centro · a X km" con un enlace **ver en mapa**.

- **Sin configurar nada**, "ver en mapa" abre Google Maps en otra pestaña ([Maps URLs](https://developers.google.com/maps/documentation/urls/get-started), sin llave).
- **Para verlo en una ventana dentro de Checador** se usa la Maps Embed API de Google: no tiene costo ni límite de
  uso, pero pide una llave y un proyecto de Google Cloud **con facturación activada** (sin ella, el mapa sale
  oscurecido con "for development purposes only").
  1. En https://console.cloud.google.com crea un proyecto (por ejemplo, `checador`) y activa la facturación con una
     tarjeta. La Maps Embed API no genera cargos.
  2. **APIs y servicios → Biblioteca** → busca **Maps Embed API** → **Habilitar**.
  3. **APIs y servicios → Credenciales → Crear credenciales → Clave de API**. En la clave:
     - **Restricciones de aplicaciones → Sitios web**: `https://checador-pruebas.jemba.mx/*`,
       `https://checador-pruebas.vercel.app/*` y `https://checador.jemba.mx/*`.
     - **Restricciones de API → Restringir clave → Maps Embed API** (solo esa).
  4. Vercel → **Environment Variables** → `GOOGLE_MAPS_EMBED_KEY` con la clave (Preview para pruebas, Production
     después). Vuelve a desplegar.

  La llave aparece en el código de la página: es pública por diseño. Lo que la protege son las dos restricciones del
  paso 3; sin ellas, otro sitio podría usarla a tu nombre.

El mapa solo se carga al tocar "ver en mapa": hasta entonces no se manda nada a Google. Al abrirlo, Google recibe las
coordenadas de esa checada y puede poner sus cookies en el navegador de quien lo abre. Menciónalo en el aviso de
privacidad junto con la ubicación al checar.

### 1.13 bis QR del centro en el kiosco (opcional)

Si un centro activa **Centros → QR en el kiosco** (migración `20261217000001_qr_centro.sql`), su kiosco muestra un QR y
un código de 6 dígitos que cambian cada 30 segundos. Quien checa con el celular toca **Leer QR del centro** en la app
(o escribe el código) y luego checa en el siguiente minuto: la checada queda marcada en el panel como «✓ QR del centro»,
«QR vencido» o «QR de otro centro». No configura nada externo: no usa GPS ni servicios de terceros, y la imagen de la
cámara no sale del teléfono (la lectura se hace en el navegador con `jsqr`).

- Necesita un kiosco con sesión abierta **de ese centro**, o uno de toda la empresa si solo hay un centro.
- Nunca impide checar, no se manda con checadas sin conexión y solo se acepta en los 2 minutos siguientes a la
  checada. Es un indicio: alguien puede mandar una foto del código en el momento.
- Activarlo o quitarlo deja desactualizados los acuerdos de las personas del centro que checan con celular.

Para revisar cuántas checadas se verificaron:

```sql
select resultado, count(*) from public.qr_evento group by resultado;
```


### 1.13 ter Vacaciones y ausencias

En la ficha de cada persona (*Trabajadores → nombre → Vacaciones y ausencias*, migración `20261219000001_ausencias.sql`)
el propietario o un administrador registra vacaciones, incapacidades, permisos y licencias. No configura nada externo.

- Son de **solo inserción**, como la bitácora: un error se corrige anulando (con motivo) y registrando de nuevo.
- El saldo de vacaciones sigue el art. 76 y el plazo del art. 81 (ver la interpretación 15 en
  `packages/jornada/README.md`). Para quien ya trabajaba antes de usar Checador, la empresa declara los días ya
  disfrutados por año de servicio.
- Al terminar unas vacaciones, la persona ve «Confirma tus vacaciones» en la app y en el kiosco. El texto confirmado lo
  arma la base de datos; su respuesta (confirma u objeta, una sola vez) es la prueba del disfrute (art. 784 fr. X).
- Una ausencia quita a la persona del aviso «no ha checado», del tablero de hoy y de «sin checadas» en el reporte por
  correo. **No cambia el cálculo de horas.** En la exportación, el CSV resumen trae una fila por día de ausencia
  (columnas `ausencia` y `vacaciones_confirmadas`, en cero horas) y en el total de cada semana los días por tipo
  (`dias_vacaciones`, `dias_incapacidad`...); las columnas nuevas van al final. El PDF las marca en cada semana y las
  lista con su confirmación o anulación.
- Checador no calcula el pago de vacaciones ni la prima vacacional (art. 80), ni registra faltas injustificadas.

Para revisar vacaciones terminadas sin respuesta:

```sql
select a.empresa_id, count(*) from public.ausencias a
 where a.tipo = 'vacaciones' and a.hasta < current_date
   and not exists (select 1 from public.ausencias_anuladas x where x.ausencia_id = a.id)
   and not exists (select 1 from public.confirmaciones_vacaciones v where v.ausencia_id = a.id)
 group by 1;
```

### 1.13 quater Rotación semanal de horarios

En *Configuración → Horarios → Rotación semanal* (migración `20261221000001_rotaciones.sql`; aparece cuando la empresa
tiene al menos dos horarios) el propietario o un administrador arma una rotación: el horario de cada semana, en orden
(2 a 6), y la semana en que empieza. Se asigna en la ficha de cada persona, en el mismo selector de horario. No configura
nada externo.

- La base guarda en la persona la jornada pactada de cada semana del ciclo (`trabajadores.rotacion_pactada`), así el
  panel, la exportación, el kiosco y WhatsApp usan la misma cifra. El descanso semanal no rota.
- Un horario que es parte de una rotación no se puede borrar, ni una rotación que alguien tiene asignada (también
  personas dadas de baja).
- Cambiar una rotación recalcula la jornada de quien la tiene, también en semanas pasadas, y deja desactualizados sus
  acuerdos si cambia el texto (interpretación 16 en `packages/jornada/README.md`). El panel lo advierte al editarla y
  sugiere exportar antes los periodos cerrados. Crear una rotación nueva y reasignarla **no** evita el recálculo: la
  jornada se guarda por persona, sin historial por fecha.

### 1.14 Cobro con Stripe (suscripción)

Precio escalonado por persona activa y fases en `docs/cobro.md`. La app crea la sesión de pago de Stripe, el portal del
cliente y ajusta la cantidad de personas con cada alta o baja; Stripe le avisa de cada cambio en la suscripción y la app
lo guarda con un secreto de servicio (migraciones 30 a 32). Sin estas variables, Configuración → Suscripción dice que
el pago llega pronto y no se cobra nada.

1. **Producto y precios en Stripe:** `STRIPE_SECRET_KEY=sk_... node --no-warnings scripts/stripe-configurar.mjs`
   (con `NODE_USE_ENV_PROXY=1` si hay un proxy de red). Crea el producto, los precios escalonados mensual y anual con
   los tramos de `apps/web/lib/precios.ts`, el IVA de 16 % y el portal del cliente. Se puede repetir sin duplicar. En la
   cuenta de prueba ya está hecho (2026-11-27). Con una llave de producción pide `--produccion`.
2. **Llave:** Stripe → **Developers → API keys** → **Secret key**. Vercel → **Environment Variables** →
   `STRIPE_SECRET_KEY` (en pruebas la de modo de prueba, `sk_test_…`, entorno Preview, rama `pruebas`).
3. **Secreto de servicio `cobro`** (distinto a los demás): en Supabase → SQL Editor,
   `select encode(extensions.gen_random_bytes(32), 'hex');` y luego
   `select public.configurar_secreto_servicio('cobro', '<secreto>');`. El mismo secreto en Vercel como
   `COBRO_SECRETO_SERVICIO`.
4. **Avisos de Stripe:** Stripe → **Developers → Webhooks → Add destination** (o "Agregar endpoint"):
   - URL: `https://checador-pruebas.jemba.mx/api/stripe/webhook?x-vercel-protection-bypass=<secreto de bypass>`
     (el mismo bypass de §1.9; producción no lo necesita: `https://checador.jemba.mx/api/stripe/webhook`).
   - Eventos: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` y
     `customer.subscription.deleted`.
   - Copia el **Signing secret** (`whsec_…`) a Vercel como `STRIPE_WEBHOOK_SECRET`.
5. Vuelve a desplegar.
6. **Probar en pruebas:** Configuración → Suscripción → **Agregar tarjeta** → en la página de Stripe usa la tarjeta de
   prueba `4242 4242 4242 4242`, cualquier fecha futura y cualquier CVC. Al volver debe decir "Tarjeta registrada: el
   primer cobro será el …". **Administrar pago y facturas** abre el portal de Stripe.

Ninguna de estas llaves lleva el prefijo `NEXT_PUBLIC_` ni se pega en chats o en el repositorio. Para producción:
activar la cuenta de Stripe (datos de la empresa y cuenta bancaria), repetir 1 a 5 con las llaves de producción y
secretos nuevos, y tener publicados los términos del servicio y el aviso de privacidad. La factura (CFDI) llega
cuando se elija el PAC.

## 2. Vercel

### 2.1 Importar el proyecto

1. En https://vercel.com/new, importa `laloam10/Checador`, en tu equipo con plan **Pro**.
2. **Root Directory:** `apps/web`. Deja activada la opción de incluir archivos fuera de esa carpeta, porque la app usa `packages/jornada`.
3. **Framework:** Next.js (se detecta solo). **Node.js:** 22.x (Project Settings → General).
4. Los comandos de instalación y compilación se dejan por omisión. npm instala el monorepo desde la raíz.

### 2.2 Variables de entorno

Solo dos, y ninguna es secreta:

| Variable | Producción | Preview y Development |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto **de producción** | URL del proyecto **de pruebas** |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Llave *publishable* de producción | Llave *publishable* de pruebas |

> ⚠️ **Nunca** pongas la llave `secret` / `service_role` en Vercel. La app no la usa (lo verificamos en el código) y saltaría toda la protección de RLS.
>
> **Las vistas previas (Preview) no deben apuntar a producción:** cada rama genera una URL pública. Además, en **Project Settings → Deployment Protection** activa la protección para las vistas previas.

### 2.2a Dominio de pruebas (`checador-pruebas.jemba.mx`)

Desde el 2026-11-29 pruebas responde en `checador-pruebas.jemba.mx` (y sigue en `checador-pruebas.vercel.app`):
- Vercel → Domains: el dominio está ligado a la rama `pruebas` (si no, apuntaría a producción).
- Cloudflare: `CNAME checador-pruebas → c072d25b9226339a.vercel-dns-016.com`, **sin proxy**.
- **Deployment Protection en Standard Protection** (todo protegido salvo los dominios propios de producción). Con la
  opción anterior («all except custom domains») un dominio propio de pruebas quedaría **público**.
- Supabase de pruebas: Site URL y Redirect URLs con el dominio nuevo; Vault `checador_url_app` (y `checador_avisos_url`)
  con el dominio nuevo; webhook de Stripe en modo de prueba con el dominio nuevo y el mismo bypass.
- Una app instalada o una passkey del dominio anterior no sirve en el nuevo: reinstalar y registrar de nuevo.
- Verificado el 2026-11-29: Auth con el dominio nuevo y un aviso real de Stripe entregado y aceptado en el dominio nuevo.

### 2.2b Ícono de pruebas

La app instalada desde pruebas (y las vistas previas y local) usa el ícono mandarina suave con la franja «PRUEBAS», el nombre
«Ch. Pruebas» y la barra superior naranja tenue; producción (`VERCEL_ENV=production`) conserva el ícono verde. Así se pueden
tener las dos instaladas en un mismo teléfono o kiosco. Lo decide `apps/web/lib/ambiente.ts`; los íconos se generan con
`node scripts/iconos.mjs`. Un teléfono que ya tenía instalada la app de pruebas puede seguir mostrando el ícono verde:
desinstálala y vuelve a instalarla.

### 2.3 Región de las funciones

**Project Settings → Functions → Function Region:** la misma región que Supabase. Por ejemplo, `iad1` para `us-east-1` o `sfo1` para `us-west-1`. Cada consulta cruza entre Vercel y Supabase, así que estar en la misma región evita latencia innecesaria al checar.

### 2.4 Dominio

1. **Project Settings → Domains** → agrega `checador.tuempresa.mx` y crea en tu DNS el registro que indique Vercel.
2. HTTPS se configura solo.
3. La app envía `Strict-Transport-Security` con `includeSubDomains; preload`. Antes de enviar tu dominio a la lista *preload* de los navegadores, asegúrate de que **todos** tus subdominios funcionen con HTTPS. Si no estás seguro, no lo envíes: la cabecera funciona igual sin estar en esa lista.

### 2.5 Versiones durante una publicación (Skew Protection)

Cuando se publica una versión, quien ya tenía Checador abierto sigue con la anterior en su navegador. Dos piezas cubren
ese desfase:

1. **Skew Protection de Vercel** (planes Pro y Enterprise). Los proyectos creados después del 19 de noviembre de 2024
   la traen activa; el de Checador sí (las páginas de `checador.jemba.mx` llevan `data-dpl-id` en `<html>`, revisado
   el 2026-11-21). Con Next.js 14.1.4 o posterior no lleva configuración: no pongas `deploymentId` en `next.config.ts`
   (en Vercel un identificador propio que se repita hace fallar el despliegue). Para revisarla: **Project Settings →
   Advanced → Skew Protection** (requiere *Automatically expose System Environment Variables* activo en
   **Environment Variables**). Si alguna vez se apaga o se cambia, vuelve a desplegar la última versión de producción.
   - Fija al despliegue que sirvió la página los archivos de JavaScript y CSS, las navegaciones dentro de la app, los
     *prefetch* y las Server Actions del panel, durante su **edad máxima** (12 horas por omisión en Pro).
   - **No fija las llamadas propias con `fetch()`**: las checadas de la PWA (`/api/eventos`), del kiosco
     (`/api/kiosco/checar`), la conformidad y la app instalada llegan siempre a la versión más reciente. Por eso esas
     rutas deben aceptar lo que mandaba la versión anterior: un cambio de formato se hace en dos publicaciones (primero
     el servidor acepta ambos formatos; después el cliente cambia).
   - Una recarga completa siempre trae la versión vigente.
2. **Aviso de versión nueva** (`lib/despliegue.ts`, ruta `/api/despliegue`). Cada página consulta la versión vigente
   al abrir, cada 5 minutos, al volver a la pestaña y al recuperar la conexión. La versión es el commit de Git
   (`VERCEL_GIT_COMMIT_SHA`): volver a desplegar el mismo commit no genera aviso.
   - Panel y pantallas de la persona trabajadora: franja "Hay una versión nueva de Checador" con botón **Actualizar**.
     No se recarga sola porque puede haber un formulario a medio llenar.
   - Kiosco: se recarga solo, pero solo en reposo (pantalla del número de empleado, vacía, sin nada enviándose), tras
     10 segundos y como máximo una vez cada 10 minutos. Antes termina de enviar su cola; lo que quede sin enviar sigue
     guardado en el dispositivo y se envía después sin duplicarse.
   - Prueba: `apps/web/e2e/actualizacion.e2e.mjs`. A mano: abre la app, publica un commit nuevo y, cuando Vercel
     termine, cambia de app y regresa; el aviso sale de inmediato. Una página abierta *después* de publicar no avisa, y
     una abierta antes de que existiera el aviso tampoco: moverse entre pantallas no la recarga (ciérrala y ábrela).

Si un despliegue tiene un error grave y las páginas abiertas no deben seguir usándolo, en la lista de despliegues
abre el menú del despliegue que lo corrige → **Skew Protection Threshold** → **Set**.

---

## 3. Seguridad que ya trae la aplicación

No requiere configuración; aquí está para que sepas qué verificar:

| Protección | Dónde | Cómo se comprobó |
|---|---|---|
| **Content Security Policy** con *nonce* por petición: solo se ejecutan scripts propios y solo se conecta al propio dominio y a Supabase | `apps/web/proxy.ts` | Un script inyectado en el HTML no se ejecuta; sin CSP, sí (control negativo). Prueba `e2e/csp.e2e.mjs` en 13 pantallas. |
| HSTS, `X-Frame-Options: DENY`, `nosniff`, `Permissions-Policy` (cámara y ubicación solo del propio sitio), sin `X-Powered-By` | `apps/web/next.config.ts` | `scripts/verificar-despliegue.sh` |
| RLS en todas las tablas; el rol anónimo sin privilegios; sin `TRUNCATE` | migraciones | `supabase/verificar-seguridad.sql` (cero hallazgos) y el CI |
| Bitácora encadenada con SHA-256, solo inserción | migraciones | 127 pruebas SQL; detección de alteraciones |
| Vincular cuentas solo con sesión iniciada por código | `vincular_mi_cuenta()` | Ataque reproducido y bloqueado, con y sin "Confirm email" |
| PIN de kiosco con bcrypt y bloqueo por intentos | migraciones | Pruebas SQL y de punta a punta |
| Evidencia (IP, dispositivo) tomada en el servidor | rutas `/api` | Pruebas de punta a punta |
| Dependencias de producción y de desarrollo | `package-lock.json` | `npm audit`: 0 vulnerabilidades |

---

## 4. Verificar el despliegue

Con la app publicada, desde tu equipo:

```bash
APP_URL=https://checador.tuempresa.mx \
SUPABASE_URL=https://TU_PROJECT_REF.supabase.co \
SUPABASE_PUBLISHABLE_KEY=sb_publishable_... \
./scripts/verificar-despliegue.sh
```

✅ Debe terminar en **"Despliegue verificado: sin fallas."** Revisa 40 puntos desde fuera, como lo haría un atacante:
- HTTPS y HSTS;
- la CSP y que el *nonce* cambie en cada petición;
- las demás cabeceras de seguridad;
- que sin sesión no se pueda checar, exportar ni usar el kiosco;
- que el reloj del servidor sea correcto;
- que el rol anónimo no pueda leer ni ejecutar nada en Supabase;
- que Auth exija confirmar el correo.

**Revisión automática semanal:** en GitHub → Settings → Secrets and variables → Actions → **Variables**, crea `APP_URL`, `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY`. El flujo `.github/workflows/verificar-produccion.yml` repite la verificación cada lunes y puedes lanzarlo a mano. Si alguien apaga una protección, el flujo falla y GitHub te avisa.

### Prueba de humo (manual, 15 minutos)

1. Desde tu celular, abre la dirección, entra con tu correo (debe llegar el código) y **registra tu empresa**.
2. Da de alta un trabajador de prueba con otro correo tuyo y con número de empleado y PIN.
3. Invita un kiosco con un tercer correo y entra con él en otra pestaña en `/kiosco`.
4. Desde el celular del "trabajador": entra, **agrega la app a la pantalla de inicio**, checa entrada y salida, y firma el acuerdo.
5. En el kiosco, checa con el número y el PIN.
6. En el panel: tablero, corrección con motivo, exportación en PDF y **Verificar ahora**.
7. Da de baja al trabajador de prueba (sus registros se conservan).

---

## 5. Operación

### Publicar cambios

Hay dos ramas con dirección fija:

| Rama | Dirección | Base de datos |
|---|---|---|
| `pruebas` | https://checador-pruebas.jemba.mx (privada: pide iniciar sesión en Vercel; también responde en checador-pruebas.vercel.app) | `checador-pruebas` |
| `main` | https://checador.jemba.mx | `checador-produccion` |

Los datos de producción no se pueden borrar de la bitácora, así que **todo se prueba primero en `pruebas`**: sube el cambio a esa rama, revísalo en la dirección de pruebas y, solo entonces, llévalo a `main`.

> Si una rama apunta a un commit que Vercel ya desplegó (por ejemplo, al crearla igual a `main`), no se compila sola: lanza el despliegue desde el panel de Vercel o con un commit nuevo.

1. Si hay migraciones nuevas: aplícalas primero en **pruebas**, después en producción (`npx supabase db push`) y corre de nuevo `verificar-seguridad.sql`.
2. Después haz `git push` a `main`: Vercel publica solo, y el CI corre las pruebas.
3. Corre `verificar-despliegue.sh`.

Las migraciones van **antes** que el código que depende de ellas. Nunca modifiques una migración ya aplicada en producción: crea una nueva.

### Respaldos
- Supabase Pro guarda respaldos diarios por 7 días, **dentro del mismo proyecto**: no sirven si se pierde el proyecto
  o la cuenta.
- La ley obliga a conservar durante la relación laboral **y un año después** (art. 804). Por eso hay un respaldo propio
  **automático cada domingo**, cifrado y fuera de Supabase (Cloudflare R2), que además prueba su propia restauración y
  la cadena de la bitácora. Configuración, avisos de falla y cómo restaurar: **`docs/respaldos.md`**.
- A mano (por ejemplo, antes de un cambio delicado): `DB_URL='(Session pooler)' ./scripts/respaldo.sh`, luego
  `./scripts/respaldo-probar.sh <carpeta>` y `./scripts/respaldo-subir.sh <carpeta>`.

### Monitoreo
- **Vercel → Logs:** errores de la app.
- **Supabase → Logs:** Auth (códigos enviados, rechazos) y la base de datos.
- Si "Verificar ahora" muestra una **alteración de la bitácora**: no corrijas nada. Exporta, conserva los registros del servidor y revisa quién tuvo acceso directo a la base.

### Cuentas de administración
- Activa la verificación en dos pasos en GitHub, Vercel, Supabase, tu proveedor de correo y tu DNS. **Quien controle tu correo o tu DNS controla los códigos de acceso.**
- Da acceso al dashboard de Supabase solo a quien lo necesite.

---

## 6. Pendientes de seguridad conocidos (para después del piloto)

| Pendiente | Riesgo | Mitigación actual |
|---|---|---|
| CAPTCHA en la pantalla de entrada | Que alguien pida muchos códigos para saturar correos | Límites de Supabase y del proveedor SMTP |
| Suplantación en el kiosco (un compañero conoce el PIN de otro) | Registros falsos | Bloqueo por intentos, bitácora, conformidad semanal |
| PINs de checadas sin conexión guardados en el dispositivo del kiosco | Lectura con acceso físico | Se borran al enviarse; usar la tableta en modo de app fija |
| Las cuentas de administración dependen de la seguridad de su correo | Robo de la cuenta | 2FA en el correo; códigos de 15 minutos |
| Constancias NOM-151 de un tercero | Una reescritura completa de la base no se detectaría desde dentro | Comprobante de conformidad con el hash para el trabajador; exportaciones registradas |

---

## 7. Lo legal antes del piloto

**Términos del servicio y aviso de privacidad** (`docs/legal/README.md`): el texto vive en
`apps/web/content/legal/` y se publica en `/terminos` y `/privacidad`. Mientras la variable de Vercel
`LEGAL_PUBLICADO` no valga `1`, en producción esas páginas dan 404 y no se pide aceptarlos; en pruebas se ven como
borrador. Al publicarlos, el alta de empresa pide aceptarlos y el panel se los pide al propietario de las empresas que
ya existían; cada aceptación queda en `aceptaciones_legales` (migración 36).

No son tareas de código, pero sin ellas no deberías dar acceso a un cliente:

1. **Aviso de privacidad.** El empleador es el *responsable* de los datos de su personal y tú eres el *encargado*. Debe decir qué datos se tratan (los de la cláusula novena del acuerdo), para qué (incluidos los recordatorios semanales por correo), y que se almacenan en servidores fuera de México. La app remite al aviso del empleador.
2. **Contrato de servicio con cada cliente**, que incluya la **cláusula de encargado del tratamiento** (qué haces con los datos, confidencialidad, qué pasa al terminar el contrato) y deje claro que el sistema es una herramienta, no asesoría legal.
3. **Revisión de la plantilla del acuerdo** (`apps/web/lib/acuerdo.ts`) y de `docs/analisis-legal.md` por un abogado laboralista.
4. **Disposiciones de la STPS:** entran en vigor el 1 de enero de 2027. Al publicarse, revisa si piden un formato de entrega o eximen a algún tamaño de empresa.
