import "server-only";

import { saldoVacaciones, type DatosLaborables, type Horario, type SaldoVacaciones } from "@checador/jornada";
import { esTipoAusencia, type Ausencia, type TipoAusencia } from "./ausencias";
import type { crearClienteServidor } from "./supabase/server";

type Cliente = Awaited<ReturnType<typeof crearClienteServidor>>;
const uno = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));

/** Ausencias de una persona, con su anulación y su confirmación (RLS: la empresa y la propia persona). */
export async function ausenciasDe(supabase: Cliente, trabajadorId: string): Promise<Ausencia[]> {
  const { data, error } = await supabase
    .from("ausencias")
    .select("id, tipo, desde, hasta, dias_laborables, nota, creado_en, ausencias_anuladas(motivo, anulado_en), confirmaciones_vacaciones(respuesta, comentario, respondido_en, evidencia)")
    .eq("trabajador_id", trabajadorId)
    .order("desde", { ascending: false });
  if (error) throw error;
  return (data ?? []).filter((a) => esTipoAusencia(a.tipo)).map((a) => {
    const an = uno(a.ausencias_anuladas as { motivo: string; anulado_en: string } | { motivo: string; anulado_en: string }[] | null);
    const confirmaciones = (Array.isArray(a.confirmaciones_vacaciones) ? a.confirmaciones_vacaciones : a.confirmaciones_vacaciones ? [a.confirmaciones_vacaciones] : []) as
      { respuesta: "confirma" | "objeta"; comentario: string | null; respondido_en: string; evidencia: { modalidad?: string } | null }[];
    const c = confirmaciones.sort((x, y) => y.respondido_en.localeCompare(x.respondido_en))[0];
    return {
      id: a.id,
      tipo: a.tipo as TipoAusencia,
      desde: a.desde,
      hasta: a.hasta,
      diasLaborables: a.dias_laborables,
      nota: a.nota,
      creadoEn: a.creado_en,
      anulada: an ? { motivo: an.motivo, en: an.anulado_en } : null,
      confirmacion: c
        ? { respuesta: c.respuesta, comentario: c.comentario, en: c.respondido_en, kiosco: c.evidencia?.modalidad === "pin_kiosco" }
        : null,
    };
  });
}

export interface VacacionesPrevia {
  anioServicio: number;
  dias: number;
  nota: string | null;
  creadoEn: string;
}

export async function vacacionesPreviasDe(supabase: Cliente, trabajadorId: string): Promise<VacacionesPrevia[]> {
  const { data, error } = await supabase
    .from("vacaciones_previas")
    .select("anio_servicio, dias, nota, creado_en")
    .eq("trabajador_id", trabajadorId)
    .order("id");
  if (error) throw error;
  return (data ?? []).map((p) => ({ anioServicio: p.anio_servicio, dias: p.dias, nota: p.nota, creadoEn: p.creado_en }));
}

/** Saldo de vacaciones (art. 76 y 81) con las vacaciones vigentes y los días previos. */
export function saldoDe(fechaIngreso: string, hoy: string, ausencias: Ausencia[], previas: VacacionesPrevia[]): SaldoVacaciones {
  // Los días previos se suman por año de servicio (las correcciones son filas negativas).
  const porAnio = new Map<number, number>();
  for (const p of previas) porAnio.set(p.anioServicio, (porAnio.get(p.anioServicio) ?? 0) + p.dias);
  return saldoVacaciones(
    fechaIngreso,
    hoy,
    ausencias.filter((a) => a.tipo === "vacaciones" && !a.anulada).map((a) => ({ desde: a.desde, dias: a.diasLaborables })),
    [...porAnio].filter(([, dias]) => dias > 0).map(([anioServicio, dias]) => ({ anioServicio, dias })),
  );
}

/** Lo que el motor necesita para contar días laborables de una persona (su horario y descansos). */
export async function datosLaborablesDe(supabase: Cliente, trabajadorId: string): Promise<(DatosLaborables & { fechaIngreso: string; fechaBaja: string | null }) | null> {
  const { data: t } = await supabase
    .from("trabajadores")
    .select("empresa_id, horario_id, sin_horario_fijo, rotacion_pactada, dia_descanso, dias_descanso_adicionales, fecha_ingreso, fecha_baja")
    .eq("id", trabajadorId)
    .maybeSingle();
  if (!t) return null;
  let horario: DatosLaborables["horario"] = null;
  let rotacion: DatosLaborables["rotacion"] = null;
  const r = t.rotacion_pactada as { inicio?: string; horarios?: string[] } | null;
  if (!t.sin_horario_fijo && r?.inicio && r.horarios?.length) {
    // Rotación semanal: cada semana aplica un horario distinto (ver 20261221000001_rotaciones.sql).
    const { data: hs } = await supabase.from("horarios").select("id, dias").in("id", r.horarios);
    const porId = new Map((hs ?? []).map((h) => [h.id as string, { dias: h.dias as Horario["dias"] }]));
    rotacion = { inicio: r.inicio, horarios: r.horarios.map((id) => porId.get(id) ?? null) };
  } else if (!t.sin_horario_fijo) {
    let horarioId = t.horario_id as string | null;
    if (!horarioId) {
      const { data: e } = await supabase.from("empresas").select("horario_predeterminado").eq("id", t.empresa_id).maybeSingle();
      horarioId = (e?.horario_predeterminado as string | null) ?? null;
    }
    if (horarioId) {
      const { data: h } = await supabase.from("horarios").select("dias").eq("id", horarioId).maybeSingle();
      if (h) horario = { dias: h.dias as Horario["dias"] };
    }
  }
  return {
    horario,
    rotacion,
    diaDescanso: t.dia_descanso,
    diasDescansoAdicionales: (t.dias_descanso_adicionales as number[] | null) ?? [],
    fechaIngreso: t.fecha_ingreso,
    fechaBaja: t.fecha_baja,
  };
}

/** Ausencias vigentes (no anuladas) de la empresa que tocan un rango de fechas. */
export async function ausenciasEnRango(
  supabase: Cliente,
  empresaId: string,
  desde: string,
  hasta: string,
  trabajadorId?: string,
): Promise<{ trabajadorId: string; tipo: TipoAusencia; desde: string; hasta: string }[]> {
  let q = supabase
    .from("ausencias")
    .select("trabajador_id, tipo, desde, hasta, ausencias_anuladas(ausencia_id)")
    .eq("empresa_id", empresaId)
    .lte("desde", hasta)
    .gte("hasta", desde);
  if (trabajadorId) q = q.eq("trabajador_id", trabajadorId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? [])
    .filter((a) => !uno(a.ausencias_anuladas as unknown) && esTipoAusencia(a.tipo))
    .map((a) => ({ trabajadorId: a.trabajador_id, tipo: a.tipo as TipoAusencia, desde: a.desde, hasta: a.hasta }));
}
