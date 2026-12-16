import { describe, expect, it } from "vitest";
import { ausenciaDelDia, diasConAusencia, diasPorTipo, estadoVacaciones, type Ausencia } from "./ausencias";

const base = (x: Partial<Ausencia>): Ausencia => ({
  id: "a", tipo: "vacaciones", desde: "2026-12-07", hasta: "2026-12-13", diasLaborables: 5, nota: null,
  creadoEn: "2026-12-01T00:00:00Z", anulada: null, confirmacion: null, ...x,
});
// Lunes a viernes laborables.
const laborable = (f: string) => ![0, 6].includes(new Date(`${f}T12:00:00Z`).getUTCDay());

describe("ausencias por día", () => {
  it("toma solo la ausencia vigente que cubre la fecha", () => {
    const anulada = base({ id: "x", tipo: "incapacidad", anulada: { motivo: "error de captura", en: "2026-12-02T00:00:00Z" } });
    const vac = base({ id: "v" });
    expect(ausenciaDelDia([anulada, vac], "2026-12-09")?.id).toBe("v");
    expect(ausenciaDelDia([anulada], "2026-12-09")).toBeNull();
    expect(ausenciaDelDia([vac], "2026-12-14")).toBeNull();
  });

  it("los días laborables cubiertos y los trabajados aunque sean descanso", () => {
    const dias = diasConAusencia([base({})], "2026-12-07", "2026-12-13", laborable, new Set(["2026-12-12"]));
    expect(dias.map((d) => d.fecha)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]);
    expect(diasPorTipo(dias).vacaciones).toBe(6);
    expect(diasPorTipo(dias).incapacidad).toBe(0);
  });

  it("recorta al rango pedido (semana) aunque la ausencia siga", () => {
    const larga = base({ tipo: "incapacidad", desde: "2026-11-30", hasta: "2026-12-20" });
    expect(diasConAusencia([larga], "2026-12-07", "2026-12-13", laborable, new Set()).length).toBe(5);
  });

  it("estado de las vacaciones frente a la confirmación (art. 784 fr. X)", () => {
    expect(estadoVacaciones(base({}), "2026-12-01")).toBe("programadas");
    expect(estadoVacaciones(base({}), "2026-12-10")).toBe("en_curso");
    expect(estadoVacaciones(base({}), "2026-12-14")).toBe("por_confirmar");
    const c = { comentario: null, en: "2026-12-14T15:00:00Z", kiosco: true };
    expect(estadoVacaciones(base({ confirmacion: { ...c, respuesta: "confirma" } }), "2026-12-15")).toBe("confirmadas");
    expect(estadoVacaciones(base({ confirmacion: { ...c, respuesta: "objeta", comentario: "trabajé el lunes" } }), "2026-12-15")).toBe("objetadas");
    expect(estadoVacaciones(base({ tipo: "incapacidad" }), "2026-12-15")).toBeNull();
    expect(estadoVacaciones(base({ anulada: { motivo: "fechas mal", en: "2026-12-02T00:00:00Z" } }), "2026-12-15")).toBeNull();
  });
});
