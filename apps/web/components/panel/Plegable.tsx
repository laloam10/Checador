"use client";

import { useEffect, useRef, useState } from "react";

/**
 * <details> que solo toma `abierto` al montarse: después lo abre y cierra la persona. Si el
 * servidor vuelve a pintar la página (por ejemplo, tras guardar), no se cierra solo y el mensaje
 * del resultado sigue a la vista. Con `id`, un enlace a «#id» lo abre y lo muestra (al cargar la
 * página o desde la misma página).
 */
export function Plegable({ abierto, className, id, resumen, children }: {
  abierto: boolean;
  className?: string;
  id?: string;
  resumen: React.ReactNode;
  children: React.ReactNode;
}) {
  const [abiertoAhora, setAbiertoAhora] = useState(abierto);
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (!id) return;
    const revisar = () => {
      if (window.location.hash === `#${id}`) {
        setAbiertoAhora(true);
        requestAnimationFrame(() => ref.current?.scrollIntoView({ block: "start" }));
      }
    };
    revisar();
    window.addEventListener("hashchange", revisar);
    return () => window.removeEventListener("hashchange", revisar);
  }, [id]);

  return (
    <details ref={ref} className={className} id={id} open={abiertoAhora} onToggle={(e) => setAbiertoAhora(e.currentTarget.open)}>
      <summary>{resumen}</summary>
      {children}
    </details>
  );
}
