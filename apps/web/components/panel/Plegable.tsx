"use client";

import { useState } from "react";

/**
 * <details> que solo toma `abierto` al montarse: después lo abre y cierra la persona. Si el
 * servidor vuelve a pintar la página (por ejemplo, tras dar de alta), no se cierra solo y el
 * mensaje del resultado sigue a la vista.
 */
export function Plegable({ abierto, className, id, resumen, children }: {
  abierto: boolean;
  className?: string;
  id?: string;
  resumen: React.ReactNode;
  children: React.ReactNode;
}) {
  const [abiertoAhora, setAbiertoAhora] = useState(abierto);
  return (
    <details className={className} id={id} open={abiertoAhora} onToggle={(e) => setAbiertoAhora(e.currentTarget.open)}>
      <summary>{resumen}</summary>
      {children}
    </details>
  );
}
