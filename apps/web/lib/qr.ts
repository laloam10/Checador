/**
 * Checada con el código QR del centro (migración 20261217000001_qr_centro.sql; interpretación 14
 * de packages/jornada/README.md). Reglas puras, sin red ni base de datos, para poder probarlas.
 *
 * El kiosco muestra un QR que cambia cada 30 s con el contenido "CHECADOR-QR:<centro>:<código>" y
 * el mismo código en 6 dígitos. La app lo lee y lo manda con la checada; la base lo valida. El QR
 * nunca impide checar: el resultado es una señal informativa.
 */

export const PREFIJO_QR = "CHECADOR-QR:";

/** Cuánto conserva la app un código leído antes de checar (la base acepta hasta 90 s). */
export const VIGENCIA_LECTURA_MS = 60_000;

export type ResultadoQr = "valido" | "vencido" | "otro_centro";

const RE_CONTENIDO = /^CHECADOR-QR:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9]{6}$/i;
const RE_CODIGO = /^[0-9]{6}$/;

/** Lo que va dentro del QR que muestra el kiosco. */
export function contenidoQr(centroId: string, codigo: string): string {
  return `${PREFIJO_QR}${centroId}:${codigo}`;
}

/**
 * Normaliza lo que leyó la cámara o escribió la persona: el contenido completo del QR, o el
 * código de 6 dígitos (se toleran espacios). null si no es un código de Checador.
 */
export function leerCodigoQr(x: unknown): string | null {
  if (typeof x !== "string" || x.length > 100) return null;
  const v = x.trim();
  if (RE_CONTENIDO.test(v)) return v;
  const digitos = v.replace(/\s+/g, "");
  return RE_CODIGO.test(digitos) ? digitos : null;
}

export function esResultadoQr(x: unknown): x is ResultadoQr {
  return x === "valido" || x === "vencido" || x === "otro_centro";
}

/** Texto para la persona después de checar. La checada ya quedó registrada en todos los casos. */
export function mensajeQr(r: ResultadoQr | null): string | null {
  switch (r) {
    case "valido":
      return "Verificada con el QR de tu centro.";
    case "vencido":
      return "El código del QR ya había cambiado, así que no quedó verificada. Tu checada sí se registró.";
    case "otro_centro":
      return "Ese QR es de otro centro de trabajo, así que no quedó verificada. Tu checada sí se registró.";
    default:
      return null;
  }
}

/** Etiqueta corta para el panel. */
export const ETIQUETA_QR: Record<ResultadoQr, string> = {
  valido: "QR del centro",
  vencido: "QR vencido",
  otro_centro: "QR de otro centro",
};
