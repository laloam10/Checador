import { NextResponse, type NextRequest } from "next/server";
import { clienteApp } from "@/lib/appMovil";
import { clienteDeSolicitud, usuarioActual } from "@/lib/supabase/server";
import { evidenciaDe } from "@/lib/evidencia";
import { parametrosUbicacion, ubicacionDeCuerpo } from "@/lib/ubicacion";
import { esResultadoQr, leerCodigoQr, type ResultadoQr } from "@/lib/qr";

const TIPOS = new Set(["entrada", "salida", "inicio_pausa", "fin_pausa"]);
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Cuerpo {
  trabajadorId?: unknown;
  tipo?: unknown;
  idCliente?: unknown;
  diferido?: unknown;
  horaDispositivo?: unknown;
  /** Ubicación al checar, si el centro la activó (lib/ubicacion.ts). Opcional. */
  ubicacion?: unknown;
  /** Código QR del centro que leyó la persona antes de checar (lib/qr.ts). Opcional. */
  qr?: unknown;
}

/**
 * Registra una checada del trabajador desde la PWA (cookie) o desde la app instalada (token).
 * La hora la fija el servidor. El origen queda en la bitácora: 'pwa' o 'app'.
 */
export async function POST(request: NextRequest) {
  const { supabase, token } = await clienteDeSolicitud(request);
  const userId = await usuarioActual(supabase, token);
  if (!userId) return error(401, "Sesión expirada. Vuelve a entrar.");

  let cuerpo: Cuerpo;
  try {
    cuerpo = (await request.json()) as Cuerpo;
  } catch {
    return error(400, "Solicitud inválida.");
  }
  const { trabajadorId, tipo, idCliente, diferido, horaDispositivo } = cuerpo;
  if (typeof trabajadorId !== "string" || !RE_UUID.test(trabajadorId)) return error(400, "Trabajador inválido.");
  if (typeof tipo !== "string" || !TIPOS.has(tipo)) return error(400, "Tipo de evento inválido.");
  if (typeof idCliente !== "string" || !RE_UUID.test(idCliente)) return error(400, "Identificador inválido.");
  const esDiferido = diferido === true;
  if (esDiferido && (typeof horaDispositivo !== "string" || Number.isNaN(Date.parse(horaDispositivo)))) {
    return error(400, "Hora del dispositivo inválida.");
  }

  const { data: trabajador } = await supabase
    .from("trabajadores")
    .select("empresa_id")
    .eq("id", trabajadorId)
    .eq("user_id", userId)
    .is("fecha_baja", null)
    .maybeSingle();
  if (!trabajador) return error(403, "No tienes un registro de trabajador activo.");

  const { data: insertado, error: errInsert } = await supabase.from("eventos").insert({
    empresa_id: trabajador.empresa_id,
    trabajador_id: trabajadorId,
    tipo,
    origen: token ? "app" : "pwa",
    // puede_salir lo impone el centro de trabajo en la base (art. 64).
    diferido: esDiferido,
    hora_dispositivo: esDiferido ? horaDispositivo : null,
    id_cliente: idCliente,
    evidencia: token
      ? { ...evidenciaDe(request), ...clienteApp(request.headers.get("x-checador-plataforma"), request.headers.get("x-checador-version")) }
      : evidenciaDe(request),
  }).select("id").single();

  if (errInsert) {
    // Reintento de un envío que ya se había guardado: no es un error.
    if (errInsert.code === "23505" && errInsert.message.includes("id_cliente")) {
      return NextResponse.json({ ok: true, duplicado: true, horaServidor: new Date().toISOString() });
    }
    if (errInsert.code === "42501") return error(403, "No tienes permiso para registrar este evento.");
    if (errInsert.code === "23514") return error(422, errInsert.message);
    console.error("Error al registrar evento", errInsert);
    return error(500, "No se pudo registrar. Intenta de nuevo.");
  }

  // La ubicación nunca hace fallar la checada: ya quedó registrada.
  const ubicacion = ubicacionDeCuerpo(cuerpo.ubicacion);
  if (ubicacion && insertado?.id) {
    const { error: errUbicacion } = await supabase.rpc("registrar_ubicacion", parametrosUbicacion(insertado.id as number, ubicacion));
    if (errUbicacion) console.error("Ubicación no registrada", errUbicacion.message);
  }

  // El QR del centro tampoco hace fallar la checada. Solo en línea: se valida con la hora del servidor.
  let qr: ResultadoQr | null = null;
  const codigoQr = leerCodigoQr(cuerpo.qr);
  if (codigoQr && !esDiferido && insertado?.id) {
    const { data: resultado, error: errQr } = await supabase.rpc("registrar_qr_checada", { p_evento: insertado.id, p_contenido: codigoQr });
    if (errQr) console.error("QR no registrado", errQr.message);
    else if (esResultadoQr(resultado)) qr = resultado;
  }

  return NextResponse.json({ ok: true, horaServidor: new Date().toISOString(), ...(qr ? { qr } : {}) });
}

function error(status: number, mensaje: string) {
  return NextResponse.json({ ok: false, error: mensaje }, { status });
}
