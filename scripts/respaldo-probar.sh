#!/usr/bin/env bash
# =============================================================================
# Prueba que un respaldo de scripts/respaldo.sh se puede restaurar: levanta un Supabase LOCAL nuevo y vacío
# (solo base y Auth, en puertos 553xx para no chocar con otro local), restaura roles, esquema, datos y cron,
# y compara las filas de cada tabla con conteos.txt. Un respaldo que nunca se ha restaurado no es un respaldo.
#
# Uso: ./scripts/respaldo-probar.sh <carpeta-del-respaldo>
# Requiere Docker y psql. Nunca restaura en pruebas ni en producción: el destino es siempre 127.0.0.1.
# =============================================================================
set -euo pipefail
ORIGEN="$(cd "${1:?Indica la carpeta del respaldo}" && pwd)"
# Versión fija y reciente: su Auth debe parecerse a la de producción (Supabase actualiza Auth antes que la CLI).
# Súbela de vez en cuando (aquí y en respaldo.sh).
CLI="${SUPABASE_CLI:-npx --yes supabase@3.7.0}"
TRABAJO="$(mktemp -d)"
DESTINO_URL="postgresql://postgres:postgres@127.0.0.1:55322/postgres"

( cd "$ORIGEN" && sha256sum --quiet -c SHA256SUMS )

limpiar() { ( cd "$TRABAJO" && $CLI stop --no-backup >/dev/null 2>&1 || true ); rm -rf "$TRABAJO"; }
trap limpiar EXIT

cd "$TRABAJO"
$CLI init --force >/dev/null
sed -i -e 's/"project_id": "[^"]*"/"project_id": "prueba-restauracion"/' \
       -e 's/port": 543\([0-9][0-9]\)/port": 553\1/' supabase/config.jsonc
$CLI start -x realtime,storage-api,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor >/dev/null

# roles.sql solo trae ajustes de roles de Supabase; algunos (GRANT SET ON PARAMETER) los reserva el superusuario
# de la plataforma y fallan sin afectar a Checador, así que no detienen la restauración.
psql "$DESTINO_URL" -X -q -f "$ORIGEN/roles.sql" >/dev/null 2>&1 || true
# Igual que la guía oficial de Supabase para restaurar en un proyecto nuevo; los datos se cargan sin
# disparadores (session_replication_role = replica) para no volver a encadenar ni validar la bitácora.
# `SET (pg_attver=…)` es un metadato interno de la imagen de Supabase que otras versiones no reconocen: se omite.
grep -v 'SET (pg_attver=' "$ORIGEN/esquema.sql" > "$TRABAJO/esquema.sql"
psql "$DESTINO_URL" -X -q --single-transaction -v ON_ERROR_STOP=1 \
  -f "$TRABAJO/esquema.sql" \
  -c 'create schema if not exists supabase_migrations;
      create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text)' \
  -c 'SET session_replication_role = replica' -f "$ORIGEN/datos.sql" >/dev/null
# auth va tabla por tabla y sin detenerse: si la versión de Auth local no tiene alguna tabla o columna nueva de
# producción, esa tabla falla sola. Lo que importa (auth.users y auth.identities) se comprueba abajo con conteos.
# (auth.sql empieza con SET session_replication_role = replica.)
psql "$DESTINO_URL" -X -q -f "$ORIGEN/auth.sql" >/dev/null 2>"$TRABAJO/auth.err" || true
if grep -qi 'error' "$TRABAJO/auth.err"; then
  echo "· auth: $(grep -ci 'error' "$TRABAJO/auth.err") errores al cargar (¿diferencia de versión de Auth?):"
  grep -i 'error' "$TRABAJO/auth.err" | sed 's/^.*[Ee][Rr][Rr][Oo][Rr]: */    /' | sort -u
fi
psql "$DESTINO_URL" -X -q -v ON_ERROR_STOP=1 -f "$ORIGEN/cron.sql" >/dev/null

fallas=0
while IFS='|' read -r tabla esperado; do
  [ -n "$tabla" ] || continue
  restaurado="$(psql "$DESTINO_URL" -X -A -t -c "select count(*) from $tabla" 2>/dev/null || echo "falta")"
  if [ "$restaurado" = "falta" ]; then
    echo "✗ $tabla: no existe en la restauración"; fallas=$((fallas + 1))
  elif [ "$restaurado" -lt "$esperado" ] && [ "$tabla" = "public.eventos" ]; then
    # La bitácora solo crece: lo restaurado nunca puede tener menos que el conteo previo.
    echo "✗ $tabla: $restaurado filas, se esperaban al menos $esperado"; fallas=$((fallas + 1))
  elif [ "$esperado" -gt 0 ] && [ "$restaurado" -eq 0 ]; then
    echo "✗ $tabla: vacía, se esperaban $esperado filas"; fallas=$((fallas + 1))
  elif [ "$restaurado" -ne "$esperado" ]; then
    echo "· $tabla: $restaurado filas (al contar había $esperado; cambió durante el respaldo)"
  fi
done < "$ORIGEN/conteos.txt"

# La cadena de hashes de cada empresa debe seguir íntegra en la copia (art. 132 fr. XXXIV: registro inalterable).
rotas="$(psql "$DESTINO_URL" -X -A -t -c 'select count(*) from public.empresas where public.verificar_cadena(id) is not null')"
if [ "$rotas" != "0" ]; then
  echo "✗ la cadena de la bitácora no cuadra en $rotas empresas"; fallas=$((fallas + 1))
fi

eventos="$(psql "$DESTINO_URL" -X -A -t -c 'select count(*) from public.eventos')"
tareas="$(psql "$DESTINO_URL" -X -A -t -c 'select count(*) from cron.job')"
if [ "$fallas" -gt 0 ]; then
  echo "La restauración NO coincide con el respaldo ($fallas fallas)." >&2
  exit 1
fi
echo "Restauración probada: $(wc -l < "$ORIGEN/conteos.txt") tablas coinciden, $eventos eventos con la cadena íntegra, $tareas tareas de cron."
