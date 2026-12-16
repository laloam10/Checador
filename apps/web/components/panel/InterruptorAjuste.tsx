"use client";

import { useState, useTransition } from "react";
import { cambiarAvisoSinEntrada, cambiarRecordatorios } from "@/app/panel/acciones";

const AJUSTES = {
  recordatorios: { accion: cambiarRecordatorios, etiqueta: "Recordatorios de conformidad por correo", estados: ["Activados", "Desactivados"] },
  sin_entrada: { accion: cambiarAvisoSinEntrada, etiqueta: "Aviso de entradas sin checar por correo", estados: ["Activado", "Desactivado"] },
} as const;

/** Interruptor de un ajuste de la empresa que guarda al tocarlo; si falla, vuelve al estado anterior y lo explica. */
export function InterruptorAjuste({ ajuste, inicial }: { ajuste: keyof typeof AJUSTES; inicial: boolean }) {
  const { accion, etiqueta, estados } = AJUSTES[ajuste];
  const id = `interruptor-${ajuste}`;
  const [activo, setActivo] = useState(inicial);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendiente, iniciar] = useTransition();

  function cambiar() {
    const nuevo = !activo;
    setActivo(nuevo);
    setMensaje(null);
    iniciar(async () => {
      const r = await accion(nuevo);
      if (!r?.ok) setActivo(!nuevo);
      setMensaje(r ? { ok: r.ok, texto: r.mensaje } : null);
    });
  }

  return (
    <div className="interruptor-fila">
      <button
        type="button"
        role="switch"
        aria-checked={activo}
        aria-labelledby={id}
        className="interruptor"
        disabled={pendiente}
        onClick={cambiar}
      >
        <span className="interruptor-perilla" />
      </button>
      <div>
        <strong id={id}>{etiqueta}</strong>
        <span className={`insignia-estado ${activo ? "insignia-ok" : "insignia-neutra"}`}>{activo ? estados[0] : estados[1]}</span>
        {mensaje && (
          <p className={mensaje.ok ? "ayuda" : "texto-error"} role="status">{mensaje.texto}</p>
        )}
      </div>
    </div>
  );
}
