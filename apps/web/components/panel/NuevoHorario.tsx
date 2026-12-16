"use client";

import { useState } from "react";

/**
 * "+ Nuevo horario" (o "+ Nueva rotación"): el formulario aparece al tocarlo. Es un componente de
 * cliente para que siga abierto (con su mensaje de "creado") cuando la página se actualiza tras guardar.
 */
export function NuevoHorario({
  abiertoAlInicio,
  children,
  titulo = "Nuevo horario",
  boton = "+ Nuevo horario",
}: {
  abiertoAlInicio: boolean;
  children: React.ReactNode;
  titulo?: string;
  boton?: string;
}) {
  const [abierto, setAbierto] = useState(abiertoAlInicio);
  return (
    <div className="nuevo-horario">
      {abierto ? (
        <>
          <div className="nuevo-horario-cabecera">
            <h3>{titulo}</h3>
            <button type="button" className="enlace" onClick={() => setAbierto(false)}>Cerrar</button>
          </div>
          {children}
        </>
      ) : (
        <button type="button" className="boton-secundario boton-agregar" onClick={() => setAbierto(true)}>
          {boton}
        </button>
      )}
    </div>
  );
}
