import { describe, expect, it } from "vitest";
import { resumenRotacion, rotacionDesdeFormulario, semanaDeRotacion } from "./rotaciones";

const form = (c: Record<string, string>) => (k: string) => c[k] ?? "";
const validos = ["m", "v", "n"];

describe("rotaciones", () => {
  it("lee el formulario y toma el lunes de la semana elegida", () => {
    const r = rotacionDesdeFormulario(form({ nombre: " Tres turnos ", horario_1: "m", horario_2: "", horario_3: "v", horario_4: "n", inicio: "2026-12-17" }), validos);
    expect(r).toEqual({ ok: true, nombre: "Tres turnos", horarios: ["m", "v", "n"], inicio: "2026-12-14" });
  });
  it("rechaza lo que no tiene sentido", () => {
    const err = (c: Record<string, string>) => (rotacionDesdeFormulario(form(c), validos) as { error: string }).error;
    const base = { nombre: "R", horario_1: "m", horario_2: "v", inicio: "2026-12-14" };
    expect(err({ ...base, nombre: " " })).toMatch(/nombre/);
    expect(err({ ...base, horario_2: "" })).toMatch(/al menos dos/);
    expect(err({ ...base, horario_2: "m" })).toMatch(/distintos/);
    expect(err({ ...base, horario_2: "x" })).toMatch(/ya no existe/);
    expect(err({ ...base, inicio: "" })).toMatch(/semana/);
  });
  it("semana de la rotación y resumen", () => {
    const r = { inicio: "2026-12-14", horarios: ["m", "v", "n"] };
    expect(semanaDeRotacion(r, "2026-12-20")).toEqual({ paso: 1, horarioId: "m" });
    expect(semanaDeRotacion(r, "2026-12-28")).toEqual({ paso: 3, horarioId: "n" });
    expect(semanaDeRotacion(r, "2026-12-07")).toEqual({ paso: 3, horarioId: "n" });
    expect(resumenRotacion(r, (id) => id.toUpperCase())).toBe("M → V → N");
  });
});
