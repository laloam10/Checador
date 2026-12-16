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
  confirmacion: { respuesta: "confirma" | "objeta"; comentario: string | null; en: string } | null;
}

/** "1 día laborable", "5 días laborables". */
export const diasLaborablesTexto = (n: number) => `${n} ${n === 1 ? "día laborable" : "días laborables"}`;
