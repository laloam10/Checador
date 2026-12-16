import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { contenidoQr } from "@/lib/qr";
import { crearClienteServidor, usuarioActual } from "@/lib/supabase/server";

const SIN_CACHE = { "Cache-Control": "no-store" };

/**
 * QR vigente del centro del kiosco (cambia cada 30 s; migración 20261217000001_qr_centro.sql).
 * La base solo lo entrega a cuentas de kiosco de un centro con el QR activado.
 */
export async function GET() {
  const supabase = await crearClienteServidor();
  if (!(await usuarioActual(supabase))) {
    return NextResponse.json({ ok: false }, { status: 401, headers: SIN_CACHE });
  }
  const { data, error } = await supabase.rpc("qr_kiosco");
  if (error) {
    console.error("qr_kiosco", error);
    return NextResponse.json({ ok: false }, { status: 500, headers: SIN_CACHE });
  }
  const r = data as { ok: boolean; centro_id?: string; codigo_qr?: string; cambia_en?: string };
  if (!r.ok || !r.centro_id || !r.codigo_qr || !r.cambia_en) {
    return NextResponse.json({ ok: false }, { headers: SIN_CACHE });
  }
  const svg = await QRCode.toString(contenidoQr(r.centro_id, r.codigo_qr), {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
    color: { dark: "#0a2103", light: "#ffffff" },
  });
  // Lo que falta para el cambio, medido con el reloj del servidor (el de la tableta puede ir mal).
  const restanMs = Math.max(1000, Date.parse(r.cambia_en) - Date.now());
  return NextResponse.json({ ok: true, codigo: r.codigo_qr, svg, restanMs }, { headers: SIN_CACHE });
}
