"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useState } from "react";
import { activarReporteCorreo } from "@/app/panel/acciones";

const clave = (empresaId: string) => `checador:tarjeta-reporte:cerrada:${empresaId}`;

/**
 * Sugerencia del tablero para quien puede activar el reporte por correo y no lo tiene
 * (20261218000001_reporte_correo.sql; viene apagado por omisión). «Ahora no» la oculta en
 * este navegador.
 */
export function TarjetaReporte({ empresaId }: { empresaId: string }) {
  const [visible, setVisible] = useState(false);
  const [estado, enviar, pendiente] = useActionState(activarReporteCorreo, null);
  useEffect(() => setVisible(localStorage.getItem(clave(empresaId)) !== "1"), [empresaId]);
  if (!visible) return null;

  const activar = (periodo: "semanal" | "mensual") => {
    const datos = new FormData();
    datos.set("reporte_correo", periodo);
    startTransition(() => enviar(datos));
  };

  return (
    <section className="tarjeta-sugerencia" aria-labelledby="titulo-tarjeta-reporte">
      {estado?.ok ? (
        <p className="mensaje mensaje-ok" role="status">{estado.mensaje}</p>
      ) : (
        <>
          <div>
            <h2 id="titulo-tarjeta-reporte">¿Quieres un resumen por correo?</h2>
            <p className="ayuda">
              Quién no checó, objeciones, acuerdos pendientes y vacaciones sin confirmar, con enlace a la exportación de horas.
              Les llega al propietario y a los administradores.
            </p>
          </div>
          <div className="tarjeta-sugerencia-acciones">
            <button className="boton" disabled={pendiente} onClick={() => activar("semanal")}>Cada lunes</button>
            <button className="boton boton-secundario" disabled={pendiente} onClick={() => activar("mensual")}>Cada mes</button>
            <button className="enlace" disabled={pendiente}
              onClick={() => { localStorage.setItem(clave(empresaId), "1"); setVisible(false); }}>
              Ahora no
            </button>
          </div>
          {estado && !estado.ok && <p className="mensaje mensaje-error" role="status">{estado.mensaje}</p>}
          <p className="ayuda tarjeta-sugerencia-pie">
            También puedes elegirlo o pedir uno de prueba en <Link href="/panel/configuracion#avisos">Configuración → Avisos</Link>.
          </p>
        </>
      )}
    </section>
  );
}
