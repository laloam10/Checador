import "server-only";

import { esResultadoQr, type ResultadoQr } from "./qr";
import type { crearClienteServidor } from "./supabase/server";

type Cliente = Awaited<ReturnType<typeof crearClienteServidor>>;

/** Verificación con el QR del centro de cada checada (RLS: el empleador y la propia persona). */
export async function qrDe(supabase: Cliente, eventoIds: number[]): Promise<Map<number, ResultadoQr>> {
  if (!eventoIds.length) return new Map();
  const { data } = await supabase.from("qr_evento").select("evento_id, resultado").in("evento_id", eventoIds);
  const mapa = new Map<number, ResultadoQr>();
  for (const f of (data ?? []) as { evento_id: number; resultado: unknown }[]) {
    if (esResultadoQr(f.resultado)) mapa.set(f.evento_id, f.resultado);
  }
  return mapa;
}
