import { describe, expect, it } from "vitest";
import { esDiaLaborable, lunesDeFecha, pasoRotacion } from "../src/index";

const r = { inicio: "2026-12-07", horarios: ["mat", "ves", "noc"] };

describe("rotación semanal", () => {
  it("lunes de la semana", () => {
    expect(lunesDeFecha("2026-12-07")).toBe("2026-12-07");
    expect(lunesDeFecha("2026-12-13")).toBe("2026-12-07");
    expect(lunesDeFecha("2026-12-14")).toBe("2026-12-14");
  });

  it("toca un horario por semana y vuelve a empezar (mismos casos que supabase/tests/119)", () => {
    expect(pasoRotacion(r, "2026-12-09")).toBe(0);
    expect(pasoRotacion(r, "2026-12-20")).toBe(1);
    expect(pasoRotacion(r, "2026-12-21")).toBe(2);
    expect(pasoRotacion(r, "2026-12-28")).toBe(0);
    expect(pasoRotacion(r, "2026-12-01")).toBe(2);
    expect(pasoRotacion(r, "2025-01-06")).toBe(((Math.round((Date.parse("2025-01-06") - Date.parse("2026-12-07")) / 604_800_000) % 3) + 3) % 3);
  });

  it("cruza el cambio de año sin saltos", () => {
    const pasos = ["2026-12-28", "2027-01-04", "2027-01-11"].map((f) => pasoRotacion(r, f));
    expect(pasos).toEqual([0, 1, 2]);
  });

  it("rechaza un inicio que no es lunes o una lista vacía", () => {
    expect(() => pasoRotacion({ inicio: "2026-12-08", horarios: ["a", "b"] }, "2026-12-09")).toThrow(RangeError);
    expect(() => pasoRotacion({ inicio: "2026-12-07", horarios: [] }, "2026-12-09")).toThrow(RangeError);
  });

  it("los días laborables siguen el horario de cada semana", () => {
    const lav = { dias: { "1": { entrada: "07:00", salida: "15:00" }, "2": { entrada: "07:00", salida: "15:00" } } };
    const sab = { dias: { "6": { entrada: "08:00", salida: "14:00" } } };
    const d = { horario: null, diaDescanso: 0, rotacion: { inicio: "2026-12-07", horarios: [lav, sab] } };
    expect(esDiaLaborable("2026-12-07", d)).toBe(true); // lunes, semana 1
    expect(esDiaLaborable("2026-12-12", d)).toBe(false); // sábado, semana 1
    expect(esDiaLaborable("2026-12-14", d)).toBe(false); // lunes, semana 2
    expect(esDiaLaborable("2026-12-19", d)).toBe(true); // sábado, semana 2
  });
});
