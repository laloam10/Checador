import "server-only";

import { calcularSemanaDesdeFilas, configDe, type FilaEvento } from "./datos";
import type { crearClienteServidor } from "./supabase/server";

type Cliente = Awaited<ReturnType<typeof crearClienteServidor>>;

export interface KioscoConfig {
  empresa: string;
  /** Enlace al aviso de privacidad de la empresa para su personal (Configuración), si lo capturó. */
  avisoPrivacidad: string | null;
  centro: string | null;
  zonaHoraria: string;
  /** Su centro registra la ubicación del kiosco al checar (migración 20261129000001_ubicacion.sql). */
  ubicacion: boolean;
  /** Muestra el QR del centro para checar desde el celular (migración 20261217000001_qr_centro.sql). */
  qr: boolean;
}

/** Configuración del kiosco si el usuario actual es una cuenta de kiosco; si no, null. */
export async function miKiosco(supabase: Cliente, userId: string): Promise<KioscoConfig | null> {
  const { data, error } = await supabase
    .from("miembros")
    .select("empresa_id, empresas(razon_social, zona_horaria, aviso_privacidad_url), centros_trabajo(nombre, zona_horaria, ubicacion_kiosco, qr_kiosco)")
    .eq("user_id", userId)
    .eq("rol", "kiosco")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const empresa = uno(data.empresas) as { razon_social: string; zona_horaria: string; aviso_privacidad_url: string | null } | null;
  const centro = uno(data.centros_trabajo) as { nombre: string; zona_horaria: string; ubicacion_kiosco: boolean; qr_kiosco: boolean } | null;
  // Un kiosco sin centro fijo atiende a toda la empresa: pide la ubicación si algún centro la activó
  // (la base solo la guarda si el centro de la persona la tiene activada).
  let ubicacion = centro?.ubicacion_kiosco ?? false;
  if (!centro) {
    const { count } = await supabase.from("centros_trabajo").select("id", { count: "exact", head: true })
      .eq("empresa_id", data.empresa_id).eq("ubicacion_kiosco", true);
    ubicacion = (count ?? 0) > 0;
  }
  // El QR es de un centro: un kiosco sin centro fijo solo lo muestra si la empresa tiene un único centro
  // (la misma regla que _qr_centro_de_kiosco en la base).
  let qr = centro?.qr_kiosco ?? false;
  if (!centro) {
    const { data: centros } = await supabase.from("centros_trabajo").select("qr_kiosco").eq("empresa_id", data.empresa_id).limit(2);
    qr = centros?.length === 1 && centros[0]!.qr_kiosco;
  }
  return {
    ubicacion,
    qr,
    empresa: empresa?.razon_social ?? "",
    avisoPrivacidad: empresa?.aviso_privacidad_url ?? null,
    centro: centro?.nombre ?? null,
    zonaHoraria: centro?.zona_horaria ?? empresa?.zona_horaria ?? "America/Mexico_City",
  };
}

/** Semana terminada que la persona aún no revisa, o que objetó y el empleador ya corrigió. */
export interface SemanaPorRevisar {
  lunes: string;
  clase: "sin_respuesta" | "corregida";
}

/** Respuesta de las funciones kiosco_* de la base. */
export interface RespuestaKiosco {
  ok: boolean;
  codigo?:
    | "NO_ES_KIOSCO"
    | "KIOSCO_BLOQUEADO"
    | "TRABAJADOR_BLOQUEADO"
    | "CREDENCIALES"
    | "TIPO"
    | "RECHAZADO"
    | "SIN_ACUERDO"
    | "SEMANA"
    | "COMENTARIO"
    | "RESUMEN"
    | "VACACIONES";
  semanas_por_revisar?: SemanaPorRevisar[];
  acuerdo_pendiente?: { id: string; version: number; contenido: string; folio: string } | null;
  /** Vacaciones terminadas sin confirmar (migración 20261219000001_ausencias.sql). */
  vacaciones_por_confirmar?: { id: string; desde: string; hasta: string; dias: number; texto: string }[];
  error?: string;
  nombre?: string;
  duplicado?: boolean;
  hora_efectiva?: string;
  /** Checada recién registrada (para asociarle la ubicación del kiosco). */
  evento_id?: number;
  eventos?: {
    id: number;
    tipo: "entrada" | "salida" | "inicio_pausa" | "fin_pausa" | "correccion" | "anulacion";
    hora_efectiva: string;
    puede_salir: boolean | null;
    corrige_evento_id: number | null;
    diferido: boolean;
  }[];
}

/** Estado HTTP según el código: los bloqueos son temporales (429) y conviene reintentar después. */
export function estadoHttp(r: RespuestaKiosco): number {
  if (r.ok) return 200;
  switch (r.codigo) {
    case "NO_ES_KIOSCO":
      return 403;
    case "KIOSCO_BLOQUEADO":
    case "TRABAJADOR_BLOQUEADO":
      return 429;
    default:
      return 422;
  }
}

/** Respuesta de kiosco_semana(): checadas de la semana y datos para calcularla. */
export interface RespuestaSemanaKiosco extends RespuestaKiosco {
  dia_descanso?: number;
  dias_descanso_adicionales?: number[];
  jornada_pactada_min?: unknown;
  zona_horaria?: string;
}

/**
 * Calcula en el servidor una semana pendiente del trabajador que se identificó en el kiosco,
 * con el mismo motor que la app del celular.
 */
export async function semanaEnKiosco(supabase: Cliente, numero: string, pin: string, lunes: string) {
  const { data, error } = await supabase.rpc("kiosco_semana", { p_numero: numero, p_pin: pin, p_lunes: lunes });
  if (error) throw error;
  const r = data as RespuestaSemanaKiosco & { eventos?: FilaEvento[] };
  if (!r.ok) return { r, calculo: null };
  const calculo = calcularSemanaDesdeFilas(
    r.eventos ?? [],
    { zonaHoraria: r.zona_horaria ?? "America/Mexico_City", config: configDe(r.dia_descanso ?? 0, r.jornada_pactada_min, r.dias_descanso_adicionales ?? []) },
    lunes,
  );
  return { r, calculo };
}

export const esLunes = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T12:00:00Z`).getUTCDay() === 1;

export function validarCredenciales(numero: unknown, pin: unknown): string | null {
  if (typeof numero !== "string" || !/^[0-9A-Za-z-]{1,20}$/.test(numero)) return "Número de empleado inválido.";
  if (typeof pin !== "string" || !/^[0-9]{4,6}$/.test(pin)) return "El PIN debe tener de 4 a 6 dígitos.";
  return null;
}

function uno<T>(v: T | T[] | null): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}
