import { describe, expect, it } from "vitest";
import { contenidoQr, esResultadoQr, leerCodigoQr, mensajeQr } from "./qr";

const CENTRO = "0b6f3c3e-1d2a-4c5b-9e8f-7a6b5c4d3e2f";

describe("código QR del centro", () => {
  it("el contenido del kiosco se lee completo", () => {
    const c = contenidoQr(CENTRO, "042917");
    expect(c).toBe(`CHECADOR-QR:${CENTRO}:042917`);
    expect(leerCodigoQr(c)).toBe(c);
    expect(leerCodigoQr(`  ${c}\n`)).toBe(c);
  });

  it("acepta el código de 6 dígitos escrito a mano, con espacios", () => {
    expect(leerCodigoQr("042917")).toBe("042917");
    expect(leerCodigoQr("042 917")).toBe("042917");
  });

  it("rechaza lo que no es un código de Checador", () => {
    for (const x of ["https://ejemplo.mx", "12345", "1234567", "abcdef", `CHECADOR-QR:no-es-uuid:042917`, `CHECADOR-QR:${CENTRO}:42917`, 42917, null, "9".repeat(200)]) {
      expect(leerCodigoQr(x)).toBeNull();
    }
  });

  it("solo resultados conocidos", () => {
    expect(esResultadoQr("valido")).toBe(true);
    expect(esResultadoQr("otro")).toBe(false);
  });

  it("los mensajes aclaran que la checada se registró igual", () => {
    expect(mensajeQr("valido")).toContain("Verificada");
    expect(mensajeQr("vencido")).toContain("sí se registró");
    expect(mensajeQr("otro_centro")).toContain("sí se registró");
    expect(mensajeQr(null)).toBeNull();
  });
});

describe("el QR del kiosco se puede leer con el lector del celular", () => {
  it("jsqr decodifica lo que genera qrcode", async () => {
    const { default: QRCode } = await import("qrcode");
    const { default: jsQR } = await import("jsqr");
    const contenido = contenidoQr(CENTRO, "042917");
    const qr = QRCode.create(contenido, { errorCorrectionLevel: "M" });
    const n = qr.modules.size;
    const escala = 6;
    const margen = 2;
    const lado = (n + margen * 2) * escala;
    const pixeles = new Uint8ClampedArray(lado * lado * 4).fill(255);
    for (let y = 0; y < lado; y++) {
      for (let x = 0; x < lado; x++) {
        const mx = Math.floor(x / escala) - margen;
        const my = Math.floor(y / escala) - margen;
        if (mx >= 0 && my >= 0 && mx < n && my < n && qr.modules.get(my, mx)) {
          const i = (y * lado + x) * 4;
          pixeles[i] = pixeles[i + 1] = pixeles[i + 2] = 0;
        }
      }
    }
    const leido = jsQR(pixeles, lado, lado);
    expect(leido?.data).toBe(contenido);
    expect(leerCodigoQr(leido?.data)).toBe(contenido);
  });
});
