/**
 * Rotación semanal de horarios (turnos rotativos; migración 20261221000001_rotaciones.sql).
 *
 * Una rotación es una lista ordenada de horarios y el lunes en que empieza el primero; cada
 * semana (lunes a domingo) toca el siguiente y, al terminar la lista, vuelve a empezar. El horario
 * de la semana da su jornada pactada (art. 58 LFT). El descanso semanal no rota (art. 69).
 * La misma regla está en SQL (`_paso_rotacion`): las dos deben dar el mismo paso.
 * Ver packages/jornada/README.md, interpretación 16.
 */
import { diaSemana, fechaAMinutos, sumarDias } from "./tiempo";
import type { FechaLocal } from "./tipos";

/** Lunes de la semana de una fecha. */
export function lunesDeFecha(fecha: FechaLocal): FechaLocal {
  return sumarDias(fecha, -((diaSemana(fecha) + 6) % 7));
}

/** Posición (desde 0) del horario que toca en la semana de `fecha`; antes del inicio también rota. */
export function pasoRotacion(rotacion: { inicio: FechaLocal; horarios: readonly unknown[] }, fecha: FechaLocal): number {
  const n = rotacion.horarios.length;
  if (n === 0) throw new RangeError("Una rotación necesita al menos un horario.");
  if (diaSemana(rotacion.inicio) !== 1) throw new RangeError(`La rotación debe empezar en lunes: ${rotacion.inicio}`);
  const semanas = Math.round((fechaAMinutos(lunesDeFecha(fecha)) - fechaAMinutos(rotacion.inicio)) / (7 * 24 * 60));
  return ((semanas % n) + n) % n;
}
