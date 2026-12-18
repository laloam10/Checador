#!/usr/bin/env bash
# =============================================================================
# Cifra un respaldo de scripts/respaldo.sh con age y lo sube a Cloudflare R2.
#
# Solo se cifra con la llave PÚBLICA (AGE_RECIPIENT, empieza con "age1"); la privada vive únicamente en el
# gestor de contraseñas del dueño. Quien tenga acceso al bucket o a este flujo no puede leer los respaldos.
#
# Uso:
#   AGE_RECIPIENT=age1… R2_ACCOUNT_ID=… R2_BUCKET=… AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=… \
#     ./scripts/respaldo-subir.sh <carpeta-del-respaldo> [prefijo]
#   Sin R2_BUCKET solo cifra y deja el archivo en una carpeta temporal (útil para probar).
# Requiere age, tar y, para subir, la AWS CLI (R2 es compatible con S3).
#
# Para restaurar: age -d -i llave.txt checador-AAAAMMDDTHHMMSSZ.tar.gz.age | tar xzf -   (ver docs/respaldos.md)
# =============================================================================
set -euo pipefail
ORIGEN="$(cd "${1:?Indica la carpeta del respaldo}" && pwd)"
PREFIJO="${2:-produccion}"
: "${AGE_RECIPIENT:?Falta AGE_RECIPIENT (llave pública de age)}"
case "$AGE_RECIPIENT" in age1*) ;; *) echo "AGE_RECIPIENT debe ser una llave pública de age (age1…)" >&2; exit 1 ;; esac

( cd "$ORIGEN" && sha256sum --quiet -c SHA256SUMS )

NOMBRE="checador-$(date -u +%Y%m%dT%H%M%SZ).tar.gz.age"
SALIDA="$(mktemp -d)"
ARCHIVO="$SALIDA/$NOMBRE"
tar -C "$ORIGEN" -czf - . | age -r "$AGE_RECIPIENT" -o "$ARCHIVO"
head -c 21 "$ARCHIVO" | grep -q '^age-encryption.org/v1' || { echo "El archivo no quedó cifrado con age" >&2; exit 1; }
TAMANO="$(stat -c %s "$ARCHIVO")"

if [ -z "${R2_BUCKET:-}" ]; then
  echo "Cifrado en $ARCHIVO ($TAMANO bytes). Sin R2_BUCKET no se sube."
  exit 0
fi
: "${R2_ACCOUNT_ID:?Falta R2_ACCOUNT_ID}"
# Acepta también el endpoint completo (https://<id>.r2.cloudflarestorage.com) por si se pegó así.
R2_ACCOUNT_ID="$(printf '%s' "$R2_ACCOUNT_ID" | tr -d '[:space:]' | sed -e 's#^https\?://##' -e 's#/.*$##' -e 's#\.r2\.cloudflarestorage\.com$##')"
if ! printf '%s' "$R2_ACCOUNT_ID" | grep -Eq '^[0-9a-f]{32}$'; then
  echo "R2_ACCOUNT_ID no parece un Account ID de Cloudflare (32 caracteres hexadecimales; tiene ${#R2_ACCOUNT_ID})." >&2
  exit 1
fi
export AWS_DEFAULT_REGION=auto
# R2 no acepta todas las sumas de verificación que la AWS CLI reciente agrega por omisión.
export AWS_REQUEST_CHECKSUM_CALCULATION=WHEN_REQUIRED AWS_RESPONSE_CHECKSUM_VALIDATION=WHEN_REQUIRED
ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
LLAVE="$PREFIJO/$NOMBRE"

aws s3 cp "$ARCHIVO" "s3://$R2_BUCKET/$LLAVE" --endpoint-url "$ENDPOINT" --only-show-errors
REMOTO="$(aws s3api head-object --bucket "$R2_BUCKET" --key "$LLAVE" --endpoint-url "$ENDPOINT" \
  --query ContentLength --output text)"
if [ "$REMOTO" != "$TAMANO" ]; then
  echo "R2 tiene $REMOTO bytes y el archivo local $TAMANO: la subida no está completa" >&2
  exit 1
fi
rm -rf "$SALIDA"
echo "Subido a R2: $LLAVE ($TAMANO bytes, cifrado)."
