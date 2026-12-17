#!/usr/bin/env bash
# =============================================================================
# Respaldo lógico de la base de producción de Checador.
#
# Los respaldos automáticos de Supabase Pro duran 7 días y viven dentro del mismo proyecto; la LFT (art. 804)
# obliga a conservar los registros durante la relación laboral y un año después. Este respaldo es la copia de
# largo plazo FUERA de Supabase. Lo corre cada semana el flujo de `docs/respaldos.md`; también sirve a mano.
#
# Uso:
#   DB_URL='postgresql://postgres.<ref>:<contraseña>@<host>.pooler.supabase.com:5432/postgres' ./scripts/respaldo.sh [carpeta]
#   (Supabase → Connect → Session pooler. NUNCA la guardes en el repositorio.)
#   Requiere Docker (la CLI de Supabase corre pg_dump en un contenedor) y psql.
#
# Genera en la carpeta:
#   roles.sql     ajustes de roles (CLI de Supabase, --role-only)
#   esquema.sql   esquema completo (tablas, funciones, RLS, disparadores)
#   datos.sql     datos de public y supabase_migrations (la bitácora y todo Checador)
#   auth.sql      datos de auth (cuentas y accesos; sin sesiones ni tokens)
#   cron.sql      las tareas de pg_cron, como llamadas a cron.schedule() (la CLI no las respalda)
#   conteos.txt   filas por tabla al empezar, para comprobar la restauración (scripts/respaldo-probar.sh)
#   SHA256SUMS
# No incluye los secretos de Vault (llave de Resend, etc.): al restaurar se vuelven a crear a mano.
# =============================================================================
set -euo pipefail
: "${DB_URL:?Falta DB_URL}"
CLI="${SUPABASE_CLI:-npx --yes supabase@3.7.0}"
DESTINO="${1:-respaldo-$(date -u +%Y%m%dT%H%M%SZ)}"
umask 077
mkdir -p "$DESTINO"

# Sesiones y tokens: no sirven en una restauración (la gente vuelve a entrar) y son lo más sensible de auth.
EXCLUIR="auth.sessions,auth.refresh_tokens,auth.one_time_tokens,auth.flow_state,auth.mfa_amr_claims"

# Conteos ANTES de respaldar: la bitácora solo crece, así que lo restaurado debe tener al menos esto.
psql "$DB_URL" -X -q -A -t -v ON_ERROR_STOP=1 > "$DESTINO/conteos.txt" <<'SQL'
select t.esquema || '.' || t.tabla || '|' ||
       (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', t.esquema, t.tabla), false, true, '')))[1]::text
from (select table_schema as esquema, table_name as tabla
        from information_schema.tables
       where table_type = 'BASE TABLE'
         and (table_schema = 'public' or (table_schema, table_name) in (('auth', 'users'), ('auth', 'identities')))) t
order by 1;
SQL

psql "$DB_URL" -X -q -A -t -v ON_ERROR_STOP=1 > "$DESTINO/cron.sql" <<'SQL'
select format('select cron.schedule(%L, %L, %L);', jobname, schedule, command) from cron.job order by jobname;
SQL

$CLI db dump --db-url "$DB_URL" --role-only -f "$DESTINO/roles.sql"
$CLI db dump --db-url "$DB_URL" -f "$DESTINO/esquema.sql"
$CLI db dump --db-url "$DB_URL" --data-only --use-copy --schema public,supabase_migrations -f "$DESTINO/datos.sql"
$CLI db dump --db-url "$DB_URL" --data-only --use-copy --schema auth -x "$EXCLUIR" -f "$DESTINO/auth.sql"

# Un respaldo sin la bitácora no es un respaldo.
grep -q '^COPY "public"."eventos"' "$DESTINO/datos.sql" || { echo "datos.sql no trae public.eventos" >&2; exit 1; }
grep -q 'CREATE TABLE IF NOT EXISTS "public"."eventos"' "$DESTINO/esquema.sql" || { echo "esquema.sql no trae public.eventos" >&2; exit 1; }
grep -q '^COPY "auth"."users"' "$DESTINO/auth.sql" || { echo "auth.sql no trae auth.users" >&2; exit 1; }

( cd "$DESTINO" && sha256sum roles.sql esquema.sql datos.sql auth.sql cron.sql conteos.txt > SHA256SUMS )
echo "Respaldo en $DESTINO ($(wc -l < "$DESTINO/conteos.txt") tablas contadas, $(wc -l < "$DESTINO/cron.sql") tareas de cron)."
echo "Siguiente paso: pruébalo (scripts/respaldo-probar.sh) y cífralo antes de guardarlo (scripts/respaldo-subir.sh)."
