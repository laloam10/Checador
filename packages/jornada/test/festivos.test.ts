import { describe, expect, it } from "vitest";
import { calcularSemana, descansoObligatorioDe, descansosObligatorios } from "../src/index.js";

/**
 * Fechas calculadas aparte (no con el motor). Son las mismas que prueba la función SQL
 * public.descanso_obligatorio en supabase/tests/115_festivos_y_aviso_sin_entrada.sql.
 */
const ESPERADAS: Record<number, string[]> = {
  2026: ["2026-01-01", "2026-02-02", "2026-03-16", "2026-05-01", "2026-09-16", "2026-11-16", "2026-12-25"],
  2027: ["2027-01-01", "2027-02-01", "2027-03-15", "2027-05-01", "2027-06-06", "2027-09-16", "2027-11-15", "2027-12-25"],
  2028: ["2028-01-01", "2028-02-07", "2028-03-20", "2028-05-01", "2028-09-16", "2028-11-20", "2028-12-25"],
  2029: ["2029-01-01", "2029-02-05", "2029-03-19", "2029-05-01", "2029-09-16", "2029-11-19", "2029-12-25"],
  2030: [
    "2030-01-01", "2030-02-04", "2030-03-18", "2030-05-01", "2030-06-02", "2030-09-16", "2030-10-01", "2030-11-18",
    "2030-12-25",
  ],
};

describe("días de descanso obligatorio (art. 74)", () => {
  for (const [anio, fechas] of Object.entries(ESPERADAS)) {
    it(`calendario ${anio}`, () => {
      expect(descansosObligatorios(Number(anio)).map((d) => d.fecha)).toEqual(fechas);
    });
  }

  it("lunes conmemorativos (fr. II, III y VI), no la fecha del aniversario", () => {
    expect(descansoObligatorioDe("2027-02-05")).toBeNull();
    expect(descansoObligatorioDe("2027-03-21")).toBeNull();
    expect(descansoObligatorioDe("2027-11-20")).toBeNull();
    expect(descansoObligatorioDe("2027-02-01")?.fundamento).toBe("LFT art. 74 fr. II");
  });

  it("transmisión del Ejecutivo (fr. VII) solo cada seis años desde 2024", () => {
    expect(descansoObligatorioDe("2030-10-01")?.fundamento).toBe("LFT art. 74 fr. VII");
    expect(descansoObligatorioDe("2027-10-01")).toBeNull();
    expect(descansoObligatorioDe("2036-10-01")).not.toBeNull();
  });

  it("jornada electoral federal (fr. IX) el primer domingo de junio cada tres años", () => {
    expect(descansoObligatorioDe("2027-06-06")).toMatchObject({ motivo: "Jornada electoral federal" });
    expect(descansoObligatorioDe("2028-06-04")).toBeNull();
    expect(descansoObligatorioDe("2033-06-05")).not.toBeNull();
  });

  it("rechaza fechas mal formadas", () => {
    expect(() => descansoObligatorioDe("2027-1-1")).toThrow(TypeError);
  });
});

describe("trabajo en día de descanso obligatorio (art. 75)", () => {
  it("genera la alerta con su fundamento y no cambia el cálculo de horas", () => {
    // Semana del lunes 28 de diciembre de 2026; el viernes 1 de enero es festivo.
    const turnos = ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"].map((f) => ({
      inicio: `${f}T08:00`,
      fin: `${f}T16:00`,
    }));
    const r = calcularSemana("2026-12-28", turnos, { diaDescanso: 0 });
    const festivo = r.alertas.filter((a) => a.codigo === "TRABAJO_EN_FESTIVO");
    expect(festivo).toHaveLength(1);
    expect(festivo[0]).toMatchObject({
      fecha: "2027-01-01",
      minutos: 8 * 60,
      fundamento: "LFT art. 74 fr. I; art. 75",
    });
    expect(festivo[0]!.mensaje).toContain("salario doble");
    expect(r.totales).toEqual({ trabajadoMin: 40 * 60, ordinariaMin: 40 * 60, extraDobleMin: 0, extraTripleMin: 0 });
  });

  it("un festivo en domingo que además es el descanso semanal genera las tres alertas", () => {
    // 6 de junio de 2027: domingo, jornada electoral federal.
    const r = calcularSemana("2027-05-31", [{ inicio: "2027-06-06T09:00", fin: "2027-06-06T13:00" }], { diaDescanso: 0 });
    expect(r.alertas.map((a) => a.codigo).sort()).toEqual(["TRABAJO_EN_DIA_DESCANSO", "TRABAJO_EN_DOMINGO", "TRABAJO_EN_FESTIVO"]);
  });

  it("sin trabajo en el festivo no hay alerta", () => {
    const r = calcularSemana("2026-12-28", [{ inicio: "2026-12-28T08:00", fin: "2026-12-28T16:00" }], { diaDescanso: 0 });
    expect(r.alertas).toEqual([]);
  });
});
