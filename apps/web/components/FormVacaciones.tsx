"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Confirmar u objetar unas vacaciones ya terminadas (art. 784 fr. X LFT). */
export function FormVacaciones({ ausenciaId, texto }: { ausenciaId: string; texto: string }) {
  const router = useRouter();
  const [objetar, setObjetar] = useState(false);
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function responder(respuesta: "confirma" | "objeta") {
    setEnviando(true);
    setError(null);
    try {
      const r = await fetch("/api/vacaciones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ausenciaId, respuesta, comentario }),
      });
      const cuerpo = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) setError(cuerpo.error ?? "No se pudo registrar tu respuesta.");
      else router.refresh();
    } catch {
      setError("Sin conexión. Intenta cuando tengas internet.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="tarjeta">
      <p className="texto-confirmacion">«{texto}»</p>
      {!objetar ? (
        <div className="acciones">
          <button className="principal" disabled={enviando} onClick={() => responder("confirma")}>
            Sí, las disfruté
          </button>
          <button className="secundario" disabled={enviando} onClick={() => setObjetar(true)}>
            No es correcto
          </button>
        </div>
      ) : (
        <>
          <label>
            ¿Qué no es correcto?
            <textarea
              rows={3}
              maxLength={2000}
              value={comentario}
              onChange={(e) => setComentario(e.target.value)}
              placeholder="Ej.: el lunes 7 sí trabajé; regresé antes"
            />
          </label>
          <div className="acciones">
            <button className="principal" disabled={enviando || !comentario.trim()} onClick={() => responder("objeta")}>
              Enviar
            </button>
            <button className="enlace" onClick={() => setObjetar(false)}>Cancelar</button>
          </div>
        </>
      )}
      {error && <p className="mensaje mensaje-error">{error}</p>}
    </div>
  );
}
