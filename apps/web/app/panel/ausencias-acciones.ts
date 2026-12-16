"use server";

import { revalidatePath } from "next/cache";
import { diasLaborablesEntre } from "@checador/jornada";
import { diasLaborablesTexto, ETIQUETA_AUSENCIA, esTipoAusencia } from "@/lib/ausencias";
import { datosLaborablesDe } from "@/lib/ausenciasDatos";
import { fecha } from "@/lib/formato";
import { esGestor, requierePanel } from "@/lib/panel";
import type { Estado } from "./acciones";

/**
 * Vacaciones y ausencias (migración 20261219000001_ausencias.sql). Todo es de solo inserción:
 * una ausencia mal capturada se anula con motivo; los días previos se corrigen con otra fila.
 */

const ok = (mensaje: string): Estado => ({ ok: true, mensaje });
const fallo = (mensaje: string): Estado => ({ ok: false, mensaje });
const texto = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mensajeError(error: { code?: string; message: string }): string {
  if (error.code === "42501") return "No tienes permiso para hacer esto.";
  if (error.code === "23505") return "Ese registro ya existe.";
  // Los mensajes de los triggers (traslape, fechas fuera de la relación, solo lectura) ya son para la persona.
  if (error.code === "23514" || error.code === "P0001") return error.message;
  console.error("Ausencias", error);
  return "No se pudo guardar. Intenta de nuevo.";
}

const refrescar = (trabajadorId: string) => revalidatePath(`/panel/trabajadores/${trabajadorId}`);

type Contexto = { ctx: Awaited<ReturnType<typeof requierePanel>>; trabajadorId: string; error?: undefined } | { error: string };

async function contexto(fd: FormData): Promise<Contexto> {
  const ctx = await requierePanel();
  if (!esGestor(ctx.rol)) return { error: "Solo el propietario o un administrador pueden registrar ausencias." };
  const trabajadorId = texto(fd, "trabajador_id");
  if (!RE_UUID.test(trabajadorId)) return { error: "Trabajador inválido." };
  return { ctx, trabajadorId };
}

export async function registrarAusencia(_: Estado, fd: FormData): Promise<Estado> {
  const c = await contexto(fd);
  if (c.error !== undefined) return fallo(c.error);
  const tipo = texto(fd, "tipo");
  const desde = texto(fd, "desde");
  const hasta = texto(fd, "hasta") || desde;
  const nota = texto(fd, "nota").slice(0, 500) || null;
  if (!esTipoAusencia(tipo)) return fallo("Elige el tipo de ausencia.");
  if (!RE_FECHA.test(desde) || !RE_FECHA.test(hasta)) return fallo("Captura las fechas.");
  if (hasta < desde) return fallo("La fecha final no puede ser anterior a la inicial.");

  const datos = await datosLaborablesDe(c.ctx.supabase, c.trabajadorId);
  if (!datos) return fallo("Trabajador no encontrado.");
  let dias: number;
  try {
    // Días laborables de la persona: sin su descanso ni los descansos obligatorios (arts. 74 y 76 LFT).
    dias = diasLaborablesEntre(desde, hasta, datos).length;
  } catch {
    return fallo("El periodo es demasiado largo: regístralo en partes de menos de un año.");
  }
  if (tipo === "vacaciones" && dias === 0) return fallo("En esas fechas la persona no tiene días laborables: no hay vacaciones que registrar.");

  const { error } = await c.ctx.supabase.from("ausencias").insert({
    empresa_id: c.ctx.empresa.id,
    trabajador_id: c.trabajadorId,
    tipo,
    desde,
    hasta,
    dias_laborables: dias,
    nota,
  });
  if (error) return fallo(mensajeError(error));
  refrescar(c.trabajadorId);
  return ok(`Registrado: ${ETIQUETA_AUSENCIA[tipo].toLowerCase()} del ${fecha(desde)} al ${fecha(hasta)}, ${diasLaborablesTexto(dias)}.`);
}

export async function anularAusencia(_: Estado, fd: FormData): Promise<Estado> {
  const c = await contexto(fd);
  if (c.error !== undefined) return fallo(c.error);
  const ausenciaId = texto(fd, "ausencia_id");
  const motivo = texto(fd, "motivo");
  if (!RE_UUID.test(ausenciaId)) return fallo("Ausencia inválida.");
  if (motivo.length < 5) return fallo("Explica por qué se anula (mínimo 5 caracteres).");
  const { error } = await c.ctx.supabase
    .from("ausencias_anuladas")
    .insert({ empresa_id: c.ctx.empresa.id, ausencia_id: ausenciaId, motivo: motivo.slice(0, 500) });
  if (error) return fallo(mensajeError(error));
  refrescar(c.trabajadorId);
  return ok("Ausencia anulada. Queda en el historial con su motivo.");
}

export async function registrarVacacionesPrevias(_: Estado, fd: FormData): Promise<Estado> {
  const c = await contexto(fd);
  if (c.error !== undefined) return fallo(c.error);
  const anio = Number(texto(fd, "anio_servicio"));
  const dias = Number(texto(fd, "dias"));
  const nota = texto(fd, "nota").slice(0, 500) || null;
  if (!Number.isInteger(anio) || anio < 1 || anio > 60) return fallo("Elige el año de servicio.");
  if (!Number.isInteger(dias) || dias === 0 || Math.abs(dias) > 60) {
    return fallo("Captura los días (de 1 a 60; usa un número negativo para corregir una captura anterior).");
  }
  const { error } = await c.ctx.supabase
    .from("vacaciones_previas")
    .insert({ empresa_id: c.ctx.empresa.id, trabajador_id: c.trabajadorId, anio_servicio: anio, dias, nota });
  if (error) return fallo(mensajeError(error));
  refrescar(c.trabajadorId);
  return ok(dias > 0 ? `Se registraron ${dias} días ya disfrutados del año ${anio}.` : `Se restaron ${-dias} días del año ${anio}.`);
}
