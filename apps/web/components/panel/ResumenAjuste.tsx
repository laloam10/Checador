export interface Etiqueta { texto: string; clase: string }

/**
 * Renglón de una lista plegable del panel (Configuración, Centros, Exportar…): ícono, título,
 * resumen de cómo está hoy y, si algo pide atención, una etiqueta.
 */
export function ResumenAjuste({ icono, titulo, detalle, etiqueta, nivel = 2 }: {
  icono: string;
  titulo: string;
  detalle: React.ReactNode;
  etiqueta?: Etiqueta | null;
  /** Nivel del título (h2 por omisión; h3 dentro de una sección con su propio h2). */
  nivel?: 2 | 3;
}) {
  const Titulo = nivel === 3 ? "h3" : "h2";
  return (
    <>
      <span className="ajuste-icono" aria-hidden>{icono}</span>
      <span className="ajuste-texto">
        <Titulo className="ajuste-titulo">{titulo}</Titulo>
        <span className="ajuste-detalle">{detalle}</span>
        {etiqueta && <span className={`insignia-estado ${etiqueta.clase} ajuste-etiqueta`}>{etiqueta.texto}</span>}
      </span>
    </>
  );
}
