/**
 * PDF del manual de usuario y de las hojas de una página. Viven en public/manual/ (los genera
 * docs/manual/fuente/generar.cjs), se sirven sin sesión (proxy.ts los excluye) y el service worker
 * no los guarda: el manual pesa varios MB.
 * La guía rápida en PDF sale de la guía web exportada (scripts/guia-html.mjs y luego
 * scripts/guia-pdf.cjs); la misma copia se publica en jemba.mx/checador.
 */
export const MANUAL = {
  usuario: "/manual/manual-de-usuario.pdf",
  trabajador: "/manual/hoja-trabajador.pdf",
  kiosco: "/manual/hoja-kiosco.pdf",
  whatsapp: "/manual/hoja-whatsapp.pdf",
  guia: "/manual/guia-rapida-checador.pdf",
} as const;

/** Atributos de un enlace a un PDF: pestaña nueva, para no dejar atrapada la app instalada (sin botón Atrás). */
export const ABRIR_PDF = { target: "_blank", rel: "noopener" } as const;
