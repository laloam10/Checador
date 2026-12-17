# Respaldos de producción

La LFT obliga al patrón a conservar los controles de asistencia durante el último año de la relación laboral y un año
después (art. 804). El Cliente es quien debe conservarlos (términos, cláusula 9.4), pero si la base de Checador se
pierde, se pierden para todos.

| Capa | Qué cubre | Qué no cubre |
|---|---|---|
| Respaldos diarios de Supabase Pro (7 días) | Un error reciente o un dato dañado esta semana | Todo lo que le pase al proyecto mismo: borrado, cuenta suspendida, pago fallido. Los respaldos viven dentro del proyecto. |
| **Respaldo semanal propio (este documento)** | Pérdida del proyecto o de la cuenta de Supabase | Lo ocurrido después del último domingo: para eso están los diarios |

## Cómo funciona

Cada domingo a las 03:17 (hora del centro), un flujo de GitHub Actions en un **repositorio privado**:

1. **Respalda** la base de producción (`scripts/respaldo.sh`): esquema, datos de `public`, cuentas de `auth` (sin
   sesiones ni tokens), historial de migraciones, tareas de `pg_cron` y un conteo de filas por tabla.
2. **Prueba la restauración** (`scripts/respaldo-probar.sh`): levanta un Supabase local vacío dentro del flujo,
   restaura todo y comprueba que cada tabla tenga sus filas y que **la cadena de hashes de la bitácora cuadre en todas
   las empresas** (`verificar_cadena`). Si algo no cuadra, el flujo falla y no sube nada.
3. **Cifra y sube** (`scripts/respaldo-subir.sh`): cifra con la llave **pública** de `age` y sube el archivo a un
   bucket privado de Cloudflare R2. La llave privada nunca está en GitHub ni en Cloudflare: quien entre al bucket o al
   repositorio no puede leer los respaldos.

Los scripts viven en este repositorio (público) y el flujo los toma de la rama `main`. El repositorio privado solo
guarda el flujo (`docs/respaldo-semanal.yml`) y los secretos. Se usa un repositorio aparte porque en uno público los
flujos programados se apagan solos tras 60 días sin actividad y los artefactos los puede descargar cualquiera.

**Lo que no se respalda:** los secretos de Vault (llave de Resend, etc.) y la configuración de Auth (SMTP, plantillas,
URLs). Se vuelven a capturar al restaurar, siguiendo `docs/publicacion.md`.

## Configuración inicial (una sola vez)

### 1. Llaves de cifrado (en tu computadora)

1. Instala `age` 1.4 o posterior: en macOS `brew install age`; en Windows `winget install --id FiloSottile.age`.
   Desde la 1.4, `age-keygen` genera por omisión una llave **post-cuántica** (la pública empieza con `age1pq1` y mide
   unos 2,000 caracteres): está bien y es la recomendada para datos que se guardan más de un año. Para descifrar
   hace falta age 1.4 o posterior.
2. Genera el par: `age-keygen -o checador-respaldos-llave.txt`
3. Guarda **el contenido completo del archivo** en tu gestor de contraseñas y una segunda copia fuera de línea (USB en
   un lugar seguro). **Si pierdes esta llave, los respaldos no sirven.** Después borra el archivo de tu escritorio.
4. La línea `# public key: age1…` es la llave pública: esa es la que va en GitHub (no es secreta). Cópiala completa,
   sin espacios ni caracteres de más.

### 2. Bucket en Cloudflare R2

1. Cloudflare → R2 → **Create bucket**: nombre `checador-respaldos`, ubicación *North America (ENAM)*.
2. En el bucket → Settings:
   - **Object lifecycle rules:** borrar objetos con prefijo `produccion/` a los **400 días** (un año más un margen;
     cada respaldo semanal trae la base completa, así que no hace falta guardar más).
   - **Bucket lock rules:** prefijo `produccion/`, retención de **90 días**. Así, aunque alguien robe la llave de R2,
     no puede borrar los respaldos recientes.
3. R2 → **Manage API tokens → Create API token:** permiso *Object Read & Write*, **solo** para el bucket
   `checador-respaldos`. Anota el *Access Key ID*, el *Secret Access Key* y el *Account ID* (aparece en la misma
   página).

### 3. Cadena de conexión de producción

1. Supabase, proyecto de producción → **Connect → Session pooler** → copia la URI.
2. Si no conoces la contraseña de la base: Project Settings → Database → **Reset database password**, con una
   contraseña larga generada por tu gestor. Checador no usa esa contraseña (la app entra con la llave *publishable*),
   así que cambiarla no afecta nada.
3. Sustituye `[YOUR-PASSWORD]` en la URI. Esa URI completa es el secreto `DB_URL`.

Se usa el *Session pooler* porque los servidores de GitHub no tienen IPv6 y la conexión directa de Supabase solo
responde por IPv6.

### 4. Repositorio privado

1. Crea `checador-respaldos` (privado) y copia `docs/respaldo-semanal.yml` a `.github/workflows/respaldo-semanal.yml`.
2. Settings → Secrets and variables → Actions:
   - **Secrets:** `DB_URL`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
   - **Variables:** `AGE_RECIPIENT` (la llave pública `age1…`), `R2_BUCKET` (`checador-respaldos`)
3. Actions → **Respaldo semanal → Run workflow**. Debe terminar con «Restauración probada: … cadena íntegra» y
   «Subido a R2: produccion/checador-….tar.gz.age». Comprueba en R2 que el archivo está ahí.

## Si falla

GitHub manda un correo cuando falla una corrida programada (a quien editó el flujo por última vez). **No lo ignores:**
la falla más común será que la versión de Auth de la CLI se quedó atrás de la de producción. En ese caso, sube la
versión fija de la CLI (`supabase@…`) en `scripts/respaldo.sh` y `scripts/respaldo-probar.sh`.

Revisa también una vez al mes que en R2 haya un archivo nuevo de cada domingo.

## Restaurar (desastre)

Es lo mismo que hace `scripts/respaldo-probar.sh` cada semana, pero contra un proyecto nuevo:

1. Descarga el archivo más reciente de R2 y descífralo:
   ```bash
   age -d -i checador-respaldos-llave.txt checador-AAAAMMDDTHHMMSSZ.tar.gz.age | tar xzf -
   sha256sum -c SHA256SUMS
   ```
2. Crea un proyecto nuevo de Supabase (región `us-east-1`, Postgres 17) y toma su URI del *Session pooler* (`NUEVA`).
3. Restaura:
   ```bash
   psql "$NUEVA" -f roles.sql            # los errores de GRANT SET ON PARAMETER son normales
   grep -v 'SET (pg_attver=' esquema.sql > esquema-limpio.sql
   psql "$NUEVA" --single-transaction -v ON_ERROR_STOP=1 -f esquema-limpio.sql \
     -c 'create schema if not exists supabase_migrations; create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text)' \
     -c 'SET session_replication_role = replica' -f datos.sql
   psql "$NUEVA" -f auth.sql
   psql "$NUEVA" -f cron.sql
   psql "$NUEVA" -c 'select count(*) from public.empresas where public.verificar_cadena(id) is not null'   # debe dar 0
   ```
4. Vuelve a configurar lo que no viaja en el respaldo, con `docs/publicacion.md`: Auth (§1.4), Vault (§1.8, §1.10),
   y en Vercel las variables de Supabase (§2.2). Actualiza `connect-src` de la CSP en `apps/web/proxy.ts`.
5. Corre `scripts/verificar-despliegue.sh` y la prueba de humo (§4).

## Costo

- R2: 10 GB gratis al mes; con los datos de hoy, cada respaldo cifrado pesa unos cuantos MB a lo sumo.
- GitHub Actions en un repositorio privado: 2,000 minutos gratis al mes; cada corrida tarda unos 10.

## Lo que se decidió no hacer

- **Restringir la red de la base a una IP:** los servidores de GitHub cambian de IP, así que el respaldo dejaría de
  funcionar. La base queda protegida por una contraseña larga y SSL obligatorio.
- **Un rol de solo lectura para respaldar:** `supabase db dump` necesita leer `auth` y los catálogos; se usa el
  usuario `postgres` con la contraseña guardada solo como secreto del repositorio privado.
