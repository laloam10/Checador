/**
 * Rotación semanal de horarios en el panel: reglas puras (sin base de datos) para poder probarlas.
 * La persona con rotación tiene cada semana el horario que le toca; el descanso semanal no rota
 * (art. 69 LFT). Ver la migración 20261221000001_rotaciones.sql y la interpretación 16 de
 * packages/jornada/README.md.
 */
import { lunesDeFecha, pasoRotacion } from "@checador/jornada";

export interface RotacionFila {
  id: string;
  nombre: string;
  horarios: string[];
  inicio: string;
}

export const MAX_PASOS_ROTACION = 6;

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Lee el formulario de una rotación. Campos: nombre, inicio (cualquier día: se toma el lunes de esa
 * semana) y horario_1 … horario_6 en orden (los vacíos se ignoran). Devuelve la rotación o el error.
 */
export function rotacionDesdeFormulario(
  valor: (campo: string) => string,
  horariosValidos: readonly string[],
): { ok: true; nombre: string; horarios: string[]; inicio: string } | { ok: false; error: string } {
  const nombre = valor("nombre").trim();
  if (!nombre) return { ok: false, error: "Escribe el nombre de la rotación." };
  if (nombre.length > 60) return { ok: false, error: "El nombre puede tener hasta 60 caracteres." };
  const horarios: string[] = [];
  for (let i = 1; i <= MAX_PASOS_ROTACION; i++) {
    const h = valor(`horario_${i}`);
    if (!h) continue;
    if (!horariosValidos.includes(h)) return { ok: false, error: "Uno de los horarios ya no existe. Recarga la página." };
    horarios.push(h);
  }
  if (horarios.length < 2) return { ok: false, error: "Una rotación necesita al menos dos semanas (dos horarios)." };
  if (new Set(horarios).size < 2) return { ok: false, error: "Usa al menos dos horarios distintos; si siempre es el mismo, asígnalo directamente." };
  const inicio = valor("inicio");
  if (!RE_FECHA.test(inicio)) return { ok: false, error: "Indica la semana en que empieza la rotación." };
  return { ok: true, nombre, horarios, inicio: lunesDeFecha(inicio) };
}

/** Horario y número de semana (1, 2, …) que tocan en `fecha`. */
export function semanaDeRotacion(r: Pick<RotacionFila, "inicio" | "horarios">, fecha: string): { paso: number; horarioId: string } {
  const paso = pasoRotacion(r, fecha);
  return { paso: paso + 1, horarioId: r.horarios[paso]! };
}

/** "Matutino → Vespertino → Nocturno". */
export function resumenRotacion(r: Pick<RotacionFila, "horarios">, nombreDe: (id: string) => string): string {
  return r.horarios.map(nombreDe).join(" → ");
}
