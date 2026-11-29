/**
 * Identidad visual según el ambiente: la app productiva (checador.jemba.mx, VERCEL_ENV=production)
 * usa el ícono verde de siempre; pruebas, vistas previas y local usan el ícono mandarina con la franja
 * «PRUEBAS» y otro nombre, para tener las dos instaladas en un mismo teléfono o kiosco sin confundirlas.
 * Los íconos se generan con scripts/iconos.mjs.
 */
export const esPruebas = () => process.env.VERCEL_ENV !== "production";

export function identidad() {
  const pruebas = esPruebas();
  return {
    nombre: pruebas ? "Checador · Pruebas" : "Checador",
    // Lo que se ve bajo el ícono en el teléfono (corto para que no se recorte).
    nombreCorto: pruebas ? "Ch. Pruebas" : "Checador",
    color: pruebas ? "#F7B98B" : "#0A2103",
    icono: pruebas ? "/icon-pruebas.svg" : "/icon.svg",
    png: (tamano: 180 | 192 | 512) => (pruebas ? `/icon-pruebas-${tamano}.png` : `/icon-${tamano}.png`),
    maskable: pruebas ? "/icon-pruebas-maskable-512.png" : "/icon-maskable-512.png",
  };
}
