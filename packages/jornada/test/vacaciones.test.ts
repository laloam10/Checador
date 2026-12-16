import { describe, expect, it } from "vitest";
import { diasLaborablesEntre, diasVacacionesDelAnio, saldoVacaciones, sumarMeses } from "../src/index.js";

describe("días por año de servicio (art. 76, reforma DOF 27-12-2022)", () => {
  it("tabla de la ley", () => {
    const tabla = [1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 25, 26, 30, 31].map((k) => [k, diasVacacionesDelAnio(k)]);
    expect(tabla).toEqual([
      [1, 12], [2, 14], [3, 16], [4, 18], [5, 20], [6, 22], [10, 22], [11, 24], [15, 24], [16, 26], [20, 26],
      [21, 28], [25, 28], [26, 30], [30, 30], [31, 32],
    ]);
  });
  it("rechaza años inválidos", () => {
    expect(() => diasVacacionesDelAnio(0)).toThrow();
    expect(() => diasVacacionesDelAnio(1.5)).toThrow();
  });
});

describe("fechas", () => {
  it("sumar meses ajusta al último día del mes", () => {
    expect(sumarMeses("2024-02-29", 12)).toBe("2025-02-28");
    expect(sumarMeses("2026-08-31", 6)).toBe("2027-02-28");
    expect(sumarMeses("2026-01-15", 6)).toBe("2026-07-15");
  });
});

describe("días laborables", () => {
  const lunesAViernes = { dias: { "1": {}, "2": {}, "3": {}, "4": {}, "5": {} } } as never;
  it("sin descansos ni festivos (art. 74)", () => {
    // Del lunes 14 al domingo 27 de diciembre de 2026: el 25 es Navidad.
    const d = diasLaborablesEntre("2026-12-14", "2026-12-27", { horario: lunesAViernes, diaDescanso: 0 });
    expect(d).toHaveLength(9);
    expect(d).not.toContain("2026-12-25");
    expect(d).not.toContain("2026-12-19");
  });
  it("sin horario, todos los días salvo los descansos", () => {
    const d = diasLaborablesEntre("2026-12-14", "2026-12-20", { horario: null, diaDescanso: 0, diasDescansoAdicionales: [6] });
    expect(d).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
  });
  it("rechaza un rango invertido", () => {
    expect(() => diasLaborablesEntre("2026-12-20", "2026-12-14", { horario: null, diaDescanso: 0 })).toThrow();
  });
});

describe("saldo de vacaciones", () => {
  it("antes del primer año no hay días ganados", () => {
    const s = saldoVacaciones("2026-03-01", "2026-12-16", []);
    expect(s.pendientes).toBe(0);
    expect(s.proximo).toEqual({ aniversario: "2027-03-01", dias: 12, anioServicio: 1 });
  });

  it("al cumplir el año: 12 días, con límite de 6 meses (art. 81)", () => {
    const s = saldoVacaciones("2025-03-01", "2026-03-01", []);
    expect(s.pendientes).toBe(12);
    expect(s.periodos[0]).toMatchObject({ anioServicio: 1, aniversario: "2026-03-01", limite: "2026-09-01", ganado: true, fueraDePlazo: false });
  });

  it("los días tomados se aplican al periodo más antiguo", () => {
    const s = saldoVacaciones("2023-06-10", "2026-07-01", [{ desde: "2026-06-15", dias: 20 }]);
    // Ganados: año 1 (12), año 2 (14), año 3 (16).
    expect(s.periodos.slice(0, 3).map((p) => p.pendientes)).toEqual([0, 6, 16]);
    expect(s.pendientes).toBe(22);
  });

  it("señala los periodos fuera de plazo", () => {
    const s = saldoVacaciones("2024-01-10", "2026-12-16", [{ desde: "2025-05-01", dias: 6 }]);
    expect(s.periodos[0]).toMatchObject({ anioServicio: 1, pendientes: 6, limite: "2025-07-10", fueraDePlazo: true });
    expect(s.periodos[1]).toMatchObject({ anioServicio: 2, pendientes: 14, limite: "2026-07-10", fueraDePlazo: true });
  });

  it("los días previos a Checador van a su año de servicio", () => {
    const s = saldoVacaciones("2022-02-01", "2026-12-16", [], [{ anioServicio: 1, dias: 12 }, { anioServicio: 2, dias: 14 }, { anioServicio: 3, dias: 10 }]);
    expect(s.periodos.slice(0, 4).map((p) => p.pendientes)).toEqual([0, 0, 6, 18]);
    expect(s.pendientes).toBe(24);
  });

  it("lo tomado antes del aniversario es un anticipo del periodo en curso", () => {
    const s = saldoVacaciones("2026-01-05", "2026-12-16", [{ desde: "2026-12-21", dias: 4 }]);
    expect(s.pendientes).toBe(0);
    expect(s.anticipados).toBe(4);
    expect(s.periodos.at(-1)).toMatchObject({ ganado: false, tomados: 4 });
  });
});
