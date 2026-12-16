"use client";

import { useEffect, useRef, useState } from "react";
import { leerCodigoQr } from "@/lib/qr";

/**
 * Lee el QR del kiosco con la cámara del teléfono, dentro de la app (en iPhone, la cámara del
 * sistema abriría Safari, donde no hay sesión). Si no hay cámara o permiso, se escribe el código
 * de 6 dígitos que el kiosco muestra debajo del QR. Nada de esto impide checar.
 */
export function LectorQr({ onLeido, onCerrar }: { onLeido: (codigo: string) => void; onCerrar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const [errorManual, setErrorManual] = useState<string | null>(null);

  useEffect(() => {
    let activo = true;
    let stream: MediaStream | null = null;
    let espera: ReturnType<typeof setTimeout> | undefined;

    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setAviso("Este navegador no permite usar la cámara. Escribe el código de 6 dígitos que aparece en el kiosco.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      } catch {
        setAviso("Sin permiso para usar la cámara. Escribe el código de 6 dígitos que aparece en el kiosco.");
        return;
      }
      const v = video.current;
      if (!activo || !v) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      v.srcObject = stream;
      await v.play().catch(() => {});
      const { default: jsQR } = await import("jsqr");
      const lienzo = document.createElement("canvas");
      const ctx = lienzo.getContext("2d", { willReadFrequently: true });

      const leer = () => {
        if (!activo) return;
        if (ctx && v.readyState >= 2 && v.videoWidth > 0) {
          // Reducir la imagen basta para un QR en pantalla y ahorra batería.
          const escala = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
          lienzo.width = Math.round(v.videoWidth * escala);
          lienzo.height = Math.round(v.videoHeight * escala);
          ctx.drawImage(v, 0, 0, lienzo.width, lienzo.height);
          const img = ctx.getImageData(0, 0, lienzo.width, lienzo.height);
          const r = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
          const codigo = r ? leerCodigoQr(r.data) : null;
          if (codigo) {
            onLeido(codigo);
            return;
          }
          if (r) setAviso("Ese QR no es el de Checador. Apunta al QR que muestra el kiosco de tu centro.");
        }
        espera = setTimeout(leer, 200);
      };
      leer();
    })();

    return () => {
      activo = false;
      clearTimeout(espera);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onLeido]);

  function enviarManual(e: React.FormEvent) {
    e.preventDefault();
    const codigo = leerCodigoQr(manual);
    if (!codigo) {
      setErrorManual("Escribe los 6 dígitos que aparecen debajo del QR.");
      return;
    }
    onLeido(codigo);
  }

  return (
    <div className="lector-qr" role="dialog" aria-modal="true" aria-labelledby="lector-qr-titulo">
      <div className="lector-qr-caja">
        <h2 id="lector-qr-titulo">QR del centro</h2>
        <p className="ayuda">Apunta la cámara al QR que muestra el kiosco.</p>
        <div className="lector-qr-video">
          <video ref={video} muted playsInline aria-label="Cámara" />
        </div>
        {aviso && <p className="mensaje mensaje-aviso" role="status">{aviso}</p>}
        <form className="lector-qr-manual" onSubmit={enviarManual}>
          <label>
            O escribe el código
            <input
              value={manual}
              onChange={(e) => {
                setManual(e.target.value);
                setErrorManual(null);
              }}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              placeholder="000000"
            />
          </label>
          <button type="submit" className="secundario">Usar código</button>
        </form>
        {errorManual && <p className="texto-error" role="alert">{errorManual}</p>}
        <button type="button" className="enlace" onClick={onCerrar}>Cancelar</button>
      </div>
    </div>
  );
}
