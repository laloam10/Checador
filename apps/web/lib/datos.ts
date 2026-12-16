import "server-only";

import {
  calcularSemana,
  pasoRotacion,
  reconstruirTurnos,
  type ConfigTrabajador,
  type DiaSemana,
  type EventoBitacora,
  type ResultadoSemana,
  type Reconstruccion,
} from "@checador/jornada";
import type { crearClienteServidor } from "./supabase/server";
import { sumarDias } from "./fechas";
import { incidenciasDeLaSemana } from "./incidencias";

export { lunesDe, sumarDias } from "./fechas";

type Cliente = Awaited<ReturnType<typeof crearClienteServidor>>;

export interface Trabajador {
  id: string;
  empresaId: string;
  nombre: string;
  empresa: string;
  /** Enlace al aviso de privacidad de la empresa para su personal (Configuración), si lo capturó. */
  avisoPrivacidad: string | null;
  centro: string;
  zonaHoraria: string;
  /** Su centro registra la ubicación del celular al checar (migración 20261129000001_ubicacion.sql). */
  ubicacionCelular: boolean;
  /** El kiosco de su centro muestra un QR para verificar la checada. */
  qrCentro: boolean;
  config: ConfigTrabajador;
  /** Rotación semanal (20261221000001_rotaciones.sql): la jornada pactada cambia por semana. */
  rotacion: RotacionPactada | null;
}

/** Copia de la rotación guardada en la persona por la base: horarios y jornada de cada paso. */
export interface RotacionPactada {
  rotacionId: string;
  inicio: string;
  horarios: string[];
  jornadas: (Record<string, number> | null)[];
}

export function rotacionDe(x: unknown): RotacionPactada | null {
  const r = x as { rotacion_id?: string; inicio?: string; horarios?: string[]; jornadas?: (Record<string, number> | null)[] } | null;
  if (!r?.inicio || !Array.isArray(r.horarios) || !r.horarios.length || !r.rotacion_id) return null;
  return { rotacionId: r.rotacion_id, inicio: r.inicio, horarios: r.horarios, jornadas: r.jornadas ?? [] };
}

/** Configuración del motor para la semana que empieza en `lunes`: con rotación, la jornada de ese paso. */
export function configDeSemana(t: Pick<Trabajador, "config" | "rotacion">, lunes: string): ConfigTrabajador {
  if (!t.rotacion) return t.config;
  const jornada = t.rotacion.jornadas[pasoRotacion(t.rotacion, lunes)] ?? null;
  return configDe(t.config.diaDescanso, jornada, t.config.diasDescansoAdicionales ?? []);
}

/** Fila completa de la bitácora (lo que necesita el panel). */
export interface FilaEvento {
  id: number;
  tipo: EventoBitacora["tipo"];
  origen: "pwa" | "app" | "kiosco" | "panel" | "whatsapp";
  hora_efectiva: string;
  hora_servidor: string;
  puede_salir: boolean | null;
  corrige_evento_id: number | null;
  diferido: boolean;
  motivo: string | null;
}

const COLUMNAS_EVENTO = "id, tipo, origen, hora_efectiva, hora_servidor, puede_salir, corrige_evento_id, diferido, motivo";
const SELECT_TRABAJADOR =
  "id, empresa_id, nombre, dia_descanso, dias_descanso_adicionales, jornada_pactada_min, rotacion_pactada, empresas(razon_social, aviso_privacidad_url), centros_trabajo(nombre, zona_horaria, ubicacion_celular, qr_kiosco)";

interface FilaTrabajador {
  id: string;
  empresa_id: string;
  nombre: string;
  dia_descanso: number;
  dias_descanso_adicionales: number[] | null;
  jornada_pactada_min: unknown;
  rotacion_pactada: unknown;
  empresas: unknown;
  centros_trabajo: unknown;
}

/** Configuración para el motor a partir de las columnas del trabajador (art. 58: distribución pactada). */
export function configDe(diaDescanso: number, jornadaPactadaMin: unknown, adicionales: number[] = []): ConfigTrabajador {
  const pactada = jornadaPactadaMin as Record<string, number> | null;
  const config: ConfigTrabajador = { diaDescanso: diaDescanso as DiaSemana };
  if (adicionales.length) config.diasDescansoAdicionales = adicionales as DiaSemana[];
  if (pactada && Object.keys(pactada).length) {
    config.jornadaPactadaMin = Object.fromEntries(
      Object.entries(pactada).map(([d, m]) => [Number(d), m]),
    ) as ConfigTrabajador["jornadaPactadaMin"] & object;
  }
  return config;
}

function filaATrabajador(t: FilaTrabajador): Trabajador {
  const centro = uno(t.centros_trabajo) as { nombre: string; zona_horaria: string; ubicacion_celular: boolean; qr_kiosco: boolean } | null;
  const empresa = uno(t.empresas) as { razon_social: string; aviso_privacidad_url: string | null } | null;
  const config = configDe(t.dia_descanso, t.jornada_pactada_min, t.dias_descanso_adicionales ?? []);
  return {
    id: t.id,
    empresaId: t.empresa_id,
    nombre: t.nombre,
    empresa: empresa?.razon_social ?? "",
    avisoPrivacidad: empresa?.aviso_privacidad_url ?? null,
    centro: centro?.nombre ?? "",
    zonaHoraria: centro?.zona_horaria ?? "America/Mexico_City",
    ubicacionCelular: centro?.ubicacion_celular ?? false,
    qrCentro: centro?.qr_kiosco ?? false,
    config,
    rotacion: rotacionDe(t.rotacion_pactada),
  };
}

/** Registros de trabajador activos vinculados al usuario actual. */
export async function misTrabajadores(supabase: Cliente, userId: string): Promise<Trabajador[]> {
  const { data, error } = await supabase
    .from("trabajadores")
    .select(SELECT_TRABAJADOR)
    .eq("user_id", userId)
    .is("fecha_baja", null)
    .order("creado_en");
  if (error) throw error;
  return ((data ?? []) as FilaTrabajador[]).map(filaATrabajador);
}

/** Personal activo de una empresa (RLS decide si el usuario puede verlo). */
export async function trabajadoresActivos(supabase: Cliente, empresaId: string): Promise<Trabajador[]> {
  const { data, error } = await supabase
    .from("trabajadores")
    .select(SELECT_TRABAJADOR)
    .eq("empresa_id", empresaId)
    .is("fecha_baja", null)
    .order("nombre");
  if (error) throw error;
  return ((data ?? []) as FilaTrabajador[]).map(filaATrabajador);
}

/** Un trabajador por id (RLS decide si el usuario puede verlo). */
export async function trabajadorPorId(supabase: Cliente, id: string): Promise<Trabajador | null> {
  const { data, error } = await supabase.from("trabajadores").select(SELECT_TRABAJADOR).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? filaATrabajador(data as FilaTrabajador) : null;
}

/**
 * Carga los eventos de un trabajador en una ventana de tiempo, más todos los
 * ajustes (correcciones y anulaciones) relacionados, aunque caigan fuera de ella.
 */
export async function cargarFilasEventos<F extends FilaEvento = FilaEvento>(
  supabase: Cliente,
  trabajadorId: string,
  desde: Date,
  hasta: Date,
  columnasExtra = "",
): Promise<F[]> {
  const COLUMNAS = columnasExtra ? `${COLUMNAS_EVENTO}, ${columnasExtra}` : COLUMNAS_EVENTO;
  const { data, error } = await supabase
    .from("eventos")
    .select(COLUMNAS)
    .eq("trabajador_id", trabajadorId)
    .gte("hora_efectiva", desde.toISOString())
    .lt("hora_efectiva", hasta.toISOString());
  if (error) throw error;

  const porId = new Map<number, F>();
  for (const e of (data ?? []) as unknown as F[]) porId.set(e.id, e);

  // Cierre transitivo: ajustes que apuntan a eventos cargados y eventos a los que apuntan los ajustes.
  for (let vuelta = 0; vuelta < 5; vuelta++) {
    const ids = [...porId.keys()];
    const objetivos = [...porId.values()]
      .map((e) => e.corrige_evento_id)
      .filter((id): id is number => id !== null && !porId.has(id));
    const [ajustes, faltantes] = await Promise.all([
      ids.length
        ? supabase.from("eventos").select(COLUMNAS).eq("trabajador_id", trabajadorId).in("corrige_evento_id", ids)
        : Promise.resolve({ data: [], error: null }),
      objetivos.length
        ? supabase.from("eventos").select(COLUMNAS).in("id", objetivos)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (ajustes.error) throw ajustes.error;
    if (faltantes.error) throw faltantes.error;
    const antes = porId.size;
    for (const e of [...(ajustes.data ?? []), ...(faltantes.data ?? [])] as unknown as F[]) porId.set(e.id, e);
    if (porId.size === antes) break;
  }

  return [...porId.values()].sort((a, b) => a.id - b.id);
}

export function filaAEvento(e: FilaEvento): EventoBitacora {
  return {
    id: e.id,
    tipo: e.tipo,
    horaEfectiva: e.hora_efectiva,
    puedeSalir: e.puede_salir,
    corrigeEventoId: e.corrige_evento_id,
    diferido: e.diferido,
  };
}

export async function cargarEventos(supabase: Cliente, trabajadorId: string, desde: Date, hasta: Date) {
  return (await cargarFilasEventos(supabase, trabajadorId, desde, hasta)).map(filaAEvento);
}

export interface SemanaTrabajador {
  filas: FilaEvento[];
  semana: ResultadoSemana;
  reconstruccion: Reconstruccion;
  eventoIds: (number | string)[];
}

/** Reconstruye y calcula la semana (lunes a domingo) que inicia en `lunes`. */
export async function semanaDeTrabajador(
  supabase: Cliente,
  trabajador: Trabajador,
  lunes: string,
): Promise<SemanaTrabajador> {
  // Margen de 2 días para turnos y zonas horarias en los bordes de la semana.
  const desde = new Date(`${lunes}T00:00:00Z`);
  desde.setUTCDate(desde.getUTCDate() - 2);
  const hasta = new Date(`${lunes}T00:00:00Z`);
  hasta.setUTCDate(hasta.getUTCDate() + 9);

  const filas = await cargarFilasEventos(supabase, trabajador.id, desde, hasta);
  return calcularSemanaDesdeFilas(filas, trabajador, lunes);
}

/**
 * Cálculo de la semana a partir de las filas ya cargadas (la app del celular las lee con
 * su sesión; el kiosco, con kiosco_semana()). Ambos muestran exactamente los mismos números.
 */
export function calcularSemanaDesdeFilas(
  filas: FilaEvento[],
  trabajador: Pick<Trabajador, "zonaHoraria" | "config"> & { rotacion?: RotacionPactada | null },
  lunes: string,
): SemanaTrabajador {
  const reconstruccion = reconstruirTurnos(filas.map(filaAEvento), trabajador.zonaHoraria);
  const domingoSiguiente = sumarDias(lunes, 7);
  const turnos = reconstruccion.turnos.filter((t) => {
    const f = t.inicio.slice(0, 10);
    return f >= lunes && f < domingoSiguiente;
  });
  const semana = calcularSemana(lunes, turnos, configDeSemana({ config: trabajador.config, rotacion: trabajador.rotacion ?? null }, lunes));
  const incidencias = incidenciasDeLaSemana(reconstruccion.incidencias, filas, trabajador.zonaHoraria, lunes);
  return {
    filas,
    semana,
    reconstruccion: { ...reconstruccion, turnos, incidencias },
    eventoIds: turnos.flatMap((t) => t.eventoIds),
  };
}

export const VERSION_RESUMEN = 1;

/** Lo que vio el trabajador al responder; se guarda con su conformidad (art. 132 XXXIV). */
export function resumenConformidad(lunes: string, { semana, reconstruccion, eventoIds }: SemanaTrabajador) {
  return {
    version: VERSION_RESUMEN,
    semana: lunes,
    totales: semana.totales,
    dias: semana.dias,
    alertas: semana.alertas.map((a) => a.codigo),
    incidencias: reconstruccion.incidencias,
    eventoIds,
  };
}

function uno<T>(v: T | T[] | null): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}
