/** Ausencias (migración 20261219000001_ausencias.sql). Sin «falta injustificada»: ver packages/jornada/README.md, 15. */
export const TIPOS_AUSENCIA = ["vacaciones", "incapacidad", "permiso_con_goce", "permiso_sin_goce", "licencia"] as const;
export type TipoAusencia = (typeof TIPOS_AUSENCIA)[number];

export const ETIQUETA_AUSENCIA: Record<TipoAusencia, string> = {
  vacaciones: "Vacaciones",
  incapacidad: "Incapacidad",
  permiso_con_goce: "Permiso con goce de sueldo",
  permiso_sin_goce: "Permiso sin goce de sueldo",
  licencia: "Licencia (maternidad o paternidad)",
};

/** Para listas cortas (tablero, semana). */
export const ETIQUETA_CORTA_AUSENCIA: Record<TipoAusencia, string> = {
  vacaciones: "vacaciones",
  incapacidad: "incapacidad",
  permiso_con_goce: "permiso con goce",
  permiso_sin_goce: "permiso sin goce",
  licencia: "licencia",
};

export const esTipoAusencia = (x: unknown): x is TipoAusencia => TIPOS_AUSENCIA.includes(x as TipoAusencia);

export interface Ausencia {
  id: string;
  tipo: TipoAusencia;
  desde: string;
  hasta: string;
  diasLaborables: number;
  nota: string | null;
  creadoEn: string;
  anulada: { motivo: string; en: string } | null;
  /** kiosco: la confirmó con número y PIN en el kiosco; si no, desde su app. */
  confirmacion: { respuesta: "confirma" | "objeta"; comentario: string | null; en: string; kiosco: boolean } | null;
}

/** "1 día laborable", "5 días laborables". */
export const diasLaborablesTexto = (n: number) => `${n} ${n === 1 ? "día laborable" : "días laborables"}`;

/** Código para columnas de CSV (sin acentos ni espacios). */
export const CODIGO_AUSENCIA: Record<TipoAusencia, string> = {
  vacaciones: "vacaciones",
  incapacidad: "incapacidad",
  permiso_con_goce: "permiso_con_goce",
  permiso_sin_goce: "permiso_sin_goce",
  licencia: "licencia",
};

/** La ausencia vigente (no anulada) que cubre una fecha; el registro impide traslapes. */
export function ausenciaDelDia(ausencias: Ausencia[], fecha: string): Ausencia | null {
  return ausencias.find((a) => !a.anulada && a.desde <= fecha && fecha <= a.hasta) ?? null;
}

/**
 * Días de un rango cubiertos por una ausencia vigente: los laborables de la persona (los que
 * cuentan en `dias_laborables`) y también los que trabajó aunque no lo fueran, para que se vea
 * si checó durante sus vacaciones o su incapacidad.
 */
export function diasConAusencia(
  ausencias: Ausencia[],
  desde: string,
  hasta: string,
  laborable: (fecha: string) => boolean,
  trabajados: ReadonlySet<string>,
): { fecha: string; ausencia: Ausencia }[] {
  const dias: { fecha: string; ausencia: Ausencia }[] = [];
  for (let f = desde; f <= hasta; f = siguienteDia(f)) {
    const a = ausenciaDelDia(ausencias, f);
    if (a && (laborable(f) || trabajados.has(f))) dias.push({ fecha: f, ausencia: a });
  }
  return dias;
}

/** Días por tipo de ausencia en una lista de días (para totales). */
export function diasPorTipo(dias: { ausencia: Ausencia }[]): Record<TipoAusencia, number> {
  const t = Object.fromEntries(TIPOS_AUSENCIA.map((x) => [x, 0])) as Record<TipoAusencia, number>;
  for (const d of dias) t[d.ausencia.tipo] += 1;
  return t;
}

/** Estado de unas vacaciones frente a la confirmación de la persona (art. 784 fr. X LFT). */
export function estadoVacaciones(a: Ausencia, hoy: string): "confirmadas" | "objetadas" | "por_confirmar" | "en_curso" | "programadas" | null {
  if (a.tipo !== "vacaciones" || a.anulada) return null;
  if (a.confirmacion) return a.confirmacion.respuesta === "confirma" ? "confirmadas" : "objetadas";
  if (a.hasta < hoy) return "por_confirmar";
  return a.desde > hoy ? "programadas" : "en_curso";
}

function siguienteDia(f: string): string {
  const d = new Date(`${f}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
