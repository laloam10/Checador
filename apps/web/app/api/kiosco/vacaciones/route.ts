import { NextResponse, type NextRequest } from "next/server";
import { evidenciaDe } from "@/lib/evidencia";
import { estadoHttp, validarCredenciales, type RespuestaKiosco } from "@/lib/kiosco";
import { crearClienteServidor, usuarioActual } from "@/lib/supabase/server";

/**
 * La persona confirma (u objeta) desde el kiosco, con su número y PIN, que disfrutó unas
 * vacaciones ya terminadas (art. 784 fr. X LFT). El texto lo arma la base de datos.
 */
export async function POST(request: NextRequest) {
  const supabase = await crearClienteServidor();
  if (!(await usuarioActual(supabase))) {
    return NextResponse.json({ ok: false, error: "Sesión del kiosco expirada." }, { status: 401 });
  }
  const { numero, pin, ausenciaId, respuesta, comentario } = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const invalido = validarCredenciales(numero, pin);
  if (invalido) return NextResponse.json({ ok: false, error: invalido }, { status: 400 });
  if (typeof ausenciaId !== "string" || !/^[0-9a-f-]{36}$/i.test(ausenciaId)) {
    return NextResponse.json({ ok: false, error: "Vacaciones inválidas." }, { status: 400 });
  }
  if (respuesta !== "confirma" && respuesta !== "objeta") {
    return NextResponse.json({ ok: false, error: "Respuesta inválida." }, { status: 400 });
  }
  const texto = typeof comentario === "string" ? comentario.trim().slice(0, 2000) : "";
  if (respuesta === "objeta" && !texto) {
    return NextResponse.json({ ok: false, error: "Explica qué no es correcto." }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("kiosco_confirmar_vacaciones", {
    p_numero: numero,
    p_pin: pin,
    p_ausencia: ausenciaId,
    p_respuesta: respuesta,
    p_comentario: texto || null,
    p_evidencia: evidenciaDe(request),
  });
  if (error) {
    console.error("kiosco_confirmar_vacaciones", error);
    return NextResponse.json({ ok: false, error: "No se pudo registrar tu respuesta." }, { status: 500 });
  }
  const r = data as RespuestaKiosco;
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: estadoHttp(r) });
  return NextResponse.json({ ok: true, nombre: r.nombre });
}
