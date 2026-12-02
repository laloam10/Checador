/**
 * Precio de Checador: escalonado por persona trabajadora activa (docs/cobro.md).
 * Cada tramo solo se aplica a las personas que caen en él (como los impuestos), así que
 * agregar a una persona nunca cuesta más que el precio de su tramo: no hay saltos.
 *
 *   Hasta 5 personas: $140 al mes (fijo).
 *   De la 6.ª a la 10.ª: $24 por persona.
 *   De la 11.ª a la 30.ª: $18 por persona.
 *   De la 31.ª a la 50.ª: $15 por persona.
 *   De la 51.ª a la 100.ª: $9 por persona.
 *   Más de 100: cotización.
 * (Decisión del 2026-12-02; antes: $199 hasta 2, $50 y $30, cotización desde 41.)
 *
 * Dinero en centavos (CLAUDE.md). Precios más IVA. Anual = 10 meses (2 de regalo).
 * Usuarios del panel (dueño, administradores, supervisores) y kioscos no cuentan.
 */
export const BASE_CENTAVOS = 14000;
export const PERSONAS_EN_BASE = 5;
export const TRAMOS = [
  { desde: 6, hasta: 10, porPersonaCentavos: 2400 },
  { desde: 11, hasta: 30, porPersonaCentavos: 1800 },
  { desde: 31, hasta: 50, porPersonaCentavos: 1500 },
  { desde: 51, hasta: 100, porPersonaCentavos: 900 },
] as const;
export const MAXIMO_SIN_COTIZAR = 100;
export const IVA = 0.16;
export const MESES_PAGADOS_AL_AÑO = 10;

export interface RenglonPrecio {
  desde: number;
  hasta: number;
  personas: number;
  porPersonaCentavos: number;
  subtotalCentavos: number;
}

export interface Precio {
  personas: number;
  /** Más de MAXIMO_SIN_COTIZAR personas: el precio se cotiza (los renglones cubren solo hasta ese número). */
  cotizar: boolean;
  renglones: RenglonPrecio[];
  mensualCentavos: number;
  ivaCentavos: number;
  mensualConIvaCentavos: number;
  anualCentavos: number;
}

export function precioMensual(personasActivas: number): Precio {
  const personas = Math.max(0, Math.floor(personasActivas));
  const renglones: RenglonPrecio[] = [];
  for (const t of TRAMOS) {
    const enTramo = Math.max(0, Math.min(personas, t.hasta) - t.desde + 1);
    if (enTramo > 0) {
      renglones.push({ desde: t.desde, hasta: t.hasta, personas: enTramo, porPersonaCentavos: t.porPersonaCentavos, subtotalCentavos: enTramo * t.porPersonaCentavos });
    }
  }
  const mensualCentavos = BASE_CENTAVOS + renglones.reduce((s, r) => s + r.subtotalCentavos, 0);
  const ivaCentavos = Math.round(mensualCentavos * IVA);
  return {
    personas,
    cotizar: personas > MAXIMO_SIN_COTIZAR,
    renglones,
    mensualCentavos,
    ivaCentavos,
    mensualConIvaCentavos: mensualCentavos + ivaCentavos,
    anualCentavos: mensualCentavos * MESES_PAGADOS_AL_AÑO,
  };
}

/** "$1,499" o "$694.84" (pesos mexicanos; sin decimales si son exactos). */
export function pesos(centavos: number): string {
  const exacto = centavos % 100 === 0;
  return `$${(centavos / 100).toLocaleString("en-US", { minimumFractionDigits: exacto ? 0 : 2, maximumFractionDigits: 2 })}`;
}
