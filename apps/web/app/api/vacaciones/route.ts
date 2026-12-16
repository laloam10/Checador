import { NextResponse, type NextRequest } from "next/server";
import { clienteDeSolicitud, usuarioActual } from "@/lib/supabase/server";
import { misTrabajadores } from "@/lib/datos";
import { evidenciaDe } from "@/lib/evidencia";

/**
 * La persona confirma (u objeta) que disfrutó unas vacaciones ya terminadas: es la prueba
 * del disfrute que la ley carga al patrón (art. 784 fr. X LFT). El texto confirmado, su hash,
 * el usuario y la hora los fija la base de datos, no el navegador.
 */
export async function POST(request: NextRequest) {
  const { supabase, token } = await clienteDeSolicitud(request);
  const userId = await usuarioActual(supabase, token);
  if (!userId) return error(401, "Sesión expirada. Vuelve a entrar.");

  let cuerpo: { ausenciaId?: unknown; respuesta?: unknown; comentario?: unknown };
  try {
    cuerpo = await request.json();
  } catch {
    return error(400, "Solicitud inválida.");
  }
  const { ausenciaId, respuesta, comentario } = cuerpo;
  if (respuesta !== "confirma" && respuesta !== "objeta") return error(400, "Respuesta inválida.");
  if (typeof ausenciaId !== "string" || !/^[0-9a-f-]{36}$/i.test(ausenciaId)) return error(400, "Vacaciones inválidas.");
  const texto = typeof comentario === "string" ? comentario.trim().slice(0, 2000) : "";
  if (respuesta === "objeta" && !texto) return error(400, "Explica qué no es correcto.");

  const trabajador = (await misTrabajadores(supabase, userId))[0];
  if (!trabajador) return error(403, "No tienes un registro de trabajador activo.");

  const { error: err } = await supabase.from("confirmaciones_vacaciones").insert({
    empresa_id: trabajador.empresaId,
    trabajador_id: trabajador.id,
    ausencia_id: ausenciaId,
    // La base de datos sustituye texto, hash, usuario y hora por los suyos.
    texto: "",
    texto_hash: "\\x",
    respuesta,
    comentario: texto || null,
    user_id: userId,
    respondido_en: new Date().toISOString(),
    evidencia: evidenciaDe(request),
  });
  if (err) {
    if (err.code === "23514" || err.code === "42501") return error(422, err.message);
    if (err.code === "23505") return error(409, "Ya respondiste por esas vacaciones.");
    console.error("Error al confirmar vacaciones", err);
    return error(500, "No se pudo registrar tu respuesta. Intenta de nuevo.");
  }
  return NextResponse.json({ ok: true });
}

function error(status: number, mensaje: string) {
  return NextResponse.json({ error: mensaje }, { status });
}
