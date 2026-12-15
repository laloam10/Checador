/**
 * Funciones que ya están programadas pero todavía no se ofrecen a los clientes.
 *
 * WhatsApp (15-dic-2026): la checada por WhatsApp existe (lib/whatsapp.ts, /api/whatsapp/webhook),
 * pero el número de Meta no está activo. Mientras WHATSAPP_DISPONIBLE no valga "1":
 * - el panel no pide el celular a quien no lo tiene ni genera códigos de activación
 *   (generarCodigoWhatsApp lo rechaza también en el servidor);
 * - la guía, la página de entrada y la descripción del sitio no la anuncian.
 * Quien ya tenía celular capturado lo conserva (borrarlo cambiaría el texto de su acuerdo,
 * lib/acuerdo.ts) y puede quitarlo desde Datos.
 *
 * Textos fijos que hay que volver a mencionar al activarlo: app/entrar/page.tsx (componente de
 * cliente) y la descripción de app/layout.tsx.
 *
 * Se lee en el servidor al atender cada página. La copia de la guía en jemba.mx se exporta aparte
 * (scripts/guia-html.mjs) y hay que volver a exportarla al activarlo.
 * Para activarlo: WHATSAPP_DISPONIBLE=1 en Vercel y volver a desplegar.
 */
export function whatsappDisponible(): boolean {
  return process.env.WHATSAPP_DISPONIBLE === "1";
}
