import { describe, expect, it } from "vitest";
import { generarTextoAcuerdo, type DatosAcuerdo } from "./acuerdo";

const base = (ubicacion?: { celular: boolean; kiosco: boolean }, t: Partial<DatosAcuerdo["trabajador"]> = {}): DatosAcuerdo => ({
  version: 1,
  fecha: "2026-11-25",
  empresa: { razonSocial: "Tortillería Doña Lupita", rfc: null },
  centro: { nombre: "Matriz", direccion: null, pausaPuedeSalir: true, ubicacion },
  trabajador: {
    nombre: "María López",
    numeroEmpleado: "101",
    curp: null,
    email: "maria@ejemplo.mx",
    diaDescanso: 0,
    jornadaPactadaMin: null,
    ...t,
  },
});

describe("cláusula de ubicación (NOVENA)", () => {
  it("apagada, el texto es idéntico al de antes: no desactualiza acuerdos firmados", () => {
    const antes = generarTextoAcuerdo(base());
    expect(generarTextoAcuerdo(base({ celular: false, kiosco: false }))).toBe(antes);
    expect(antes).toContain("No se recaban datos biométricos ni de ubicación.");
  });

  it("encendida, dice para qué métodos, que no impide registrar y que se borra a los 90 días", () => {
    const texto = generarTextoAcuerdo(base({ celular: true, kiosco: true }));
    expect(texto).toContain("en los registros desde su teléfono celular y desde el kiosco se registra la ubicación aproximada");
    expect(texto).toContain("no impide hacer el registro");
    expect(texto).toContain("se elimina a los 90 días");
    expect(texto).not.toContain("ni de ubicación");
  });

  it("solo para los métodos que la persona usa", () => {
    expect(generarTextoAcuerdo(base({ celular: true, kiosco: false }, { email: null }))).toContain("ni de ubicación");
    expect(generarTextoAcuerdo(base({ celular: false, kiosco: true }, { email: null }))).toContain("en los registros desde el kiosco se registra");
  });
});

describe("QR del centro (SEGUNDA y NOVENA)", () => {
  const conQr = (qr: boolean, t: Partial<DatosAcuerdo["trabajador"]> = {}, ubicacion?: { celular: boolean; kiosco: boolean }) => {
    const d = base(ubicacion, t);
    return { ...d, centro: { ...d.centro, qr } };
  };

  it("apagado, el texto es idéntico al de antes: no desactualiza acuerdos firmados", () => {
    expect(generarTextoAcuerdo(conQr(false))).toBe(generarTextoAcuerdo(base()));
  });

  it("encendido, explica la lectura opcional, qué se guarda y que no hay imágenes", () => {
    const texto = generarTextoAcuerdo(conQr(true));
    expect(texto).toContain("puede leer con la aplicación el código QR que muestra el kiosco");
    expect(texto).toContain("Leer el código es opcional y no impide hacer el registro.");
    expect(texto).toContain("No se recaban datos biométricos ni la ubicación del dispositivo.");
    expect(texto).toContain("no se guardan imágenes");
    expect(texto).not.toContain("ni de ubicación.");
  });

  it("con ubicación también activada, conserva la cláusula de ubicación y agrega la del QR", () => {
    const texto = generarTextoAcuerdo(conQr(true, {}, { celular: true, kiosco: false }));
    expect(texto).toContain("se registra la ubicación aproximada");
    expect(texto).toContain("no se guardan imágenes");
  });

  it("sin correo (solo kiosco), el QR no aplica y el texto no cambia", () => {
    const sinCorreo = { email: null };
    expect(generarTextoAcuerdo(conQr(true, sinCorreo))).toBe(generarTextoAcuerdo(base(undefined, sinCorreo)));
  });
});

describe("rotación semanal (TERCERA)", () => {
  const ocho = { "1": 480, "2": 480, "3": 480, "4": 480, "5": 480 };
  it("sin rotación, el texto es idéntico al de antes", () => {
    const antes = generarTextoAcuerdo(base(undefined, { jornadaPactadaMin: ocho }));
    expect(generarTextoAcuerdo(base(undefined, { jornadaPactadaMin: ocho, rotacion: null }))).toBe(antes);
    expect(antes).toContain("distribución de la jornada ordinaria (artículo 58 de la Ley Federal del Trabajo): lunes: 8 h;");
  });
  it("con rotación, describe cada semana del ciclo y su inicio; el descanso no rota", () => {
    const texto = generarTextoAcuerdo(base(undefined, {
      diaDescanso: 0,
      rotacion: { inicio: "2026-12-14", jornadas: [ocho, { "1": 450, "2": 450, "3": 450, "4": 450, "5": 450, "6": 420 }] },
    }));
    expect(texto).toContain("rota de horario cada semana");
    expect(texto).toContain("a partir de la semana que inicia el lunes 14 de diciembre de 2026");
    expect(texto).toContain("semana 1, lunes: 8 h; martes: 8 h;");
    expect(texto).toContain("semana 2, lunes: 7 h 30 min;");
    expect(texto).toContain("sábado: 7 h.");
    expect(texto).toContain("El día de descanso semanal será el domingo");
  });
});
