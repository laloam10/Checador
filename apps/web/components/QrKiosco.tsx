"use client";

import { useEffect, useState } from "react";

export interface QrVigente {
  codigo: string;
  svg: string;
}

/**
 * Pide al servidor el QR vigente del centro y lo renueva cuando cambia (cada 30 s).
 * Sin conexión o si el centro lo desactivó, devuelve null: el kiosco sigue funcionando igual.
 */
export function useQrKiosco(activo: boolean): QrVigente | null {
  const [qr, setQr] = useState<QrVigente | null>(null);

  useEffect(() => {
    if (!activo) {
      setQr(null);
      return;
    }
    let cancelado = false;
    let t: ReturnType<typeof setTimeout> | undefined;
    const pedir = async () => {
      clearTimeout(t);
      let espera = 30_000;
      try {
        const res = await fetch("/api/kiosco/qr", { cache: "no-store" });
        const r = (await res.json()) as { ok: boolean; codigo?: string; svg?: string; restanMs?: number };
        if (cancelado) return;
        if (r.ok && r.codigo && r.svg) {
          setQr({ codigo: r.codigo, svg: r.svg });
          // Medio segundo después del cambio, para no pedir el código que está por vencer.
          espera = (r.restanMs ?? 30_000) + 500;
        } else {
          setQr(null);
        }
      } catch {
        if (!cancelado) setQr(null);
        espera = 10_000;
      }
      if (!cancelado) t = setTimeout(pedir, espera);
    };
    void pedir();
    // Una tableta suspendida congela los temporizadores: al volver, pide el código de inmediato.
    const visible = () => document.visibilityState === "visible" && void pedir();
    document.addEventListener("visibilitychange", visible);
    return () => {
      cancelado = true;
      clearTimeout(t);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [activo]);

  return qr;
}

/** El QR y su código de 6 dígitos (para quien no puede usar la cámara). */
export function QrKiosco({ qr, compacto = false }: { qr: QrVigente; compacto?: boolean }) {
  return (
    <figure className={compacto ? "qr-kiosco qr-kiosco-compacto" : "qr-kiosco"} aria-label="QR del centro para checar desde el celular">
      {/* SVG generado en nuestro servidor con la librería qrcode a partir de un uuid y 6 dígitos. */}
      <div className="qr-kiosco-imagen" dangerouslySetInnerHTML={{ __html: qr.svg }} />
      <figcaption>
        <span className="qr-kiosco-instruccion">¿Checas con tu celular? Lee este QR en la app Checador</span>
        <span className="qr-kiosco-codigo" aria-label={`Código ${qr.codigo.split("").join(" ")}`}>
          {qr.codigo.slice(0, 3)} {qr.codigo.slice(3)}
        </span>
      </figcaption>
    </figure>
  );
}
