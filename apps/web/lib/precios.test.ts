import { describe, expect, it } from "vitest";
import { pesos, precioMensual } from "./precios";

describe("precioMensual", () => {
  const casos: [number, number][] = [
    [0, 14000], [1, 14000], [5, 14000], [6, 16400], [10, 26000], [11, 27800], [20, 44000],
    [30, 62000], [31, 63500], [40, 77000], [50, 92000], [51, 92900], [100, 137000],
  ];
  it.each(casos)("%i personas cuestan %i centavos al mes", (personas, centavos) => {
    expect(precioMensual(personas).mensualCentavos).toBe(centavos);
  });

  it("agregar a una persona nunca cuesta más de $24 (sin saltos)", () => {
    for (let n = 1; n <= 100; n++) {
      const diferencia = precioMensual(n).mensualCentavos - precioMensual(n - 1).mensualCentavos;
      expect(diferencia).toBeLessThanOrEqual(2400);
      expect(diferencia).toBeGreaterThanOrEqual(0);
    }
  });

  it("desglosa por tramo, calcula el IVA y el año cuesta 10 meses", () => {
    const p = precioMensual(12);
    expect(p.renglones).toEqual([
      { desde: 6, hasta: 10, personas: 5, porPersonaCentavos: 2400, subtotalCentavos: 12000 },
      { desde: 11, hasta: 30, personas: 2, porPersonaCentavos: 1800, subtotalCentavos: 3600 },
    ]);
    expect(p.mensualCentavos).toBe(29600);
    expect(p.ivaCentavos).toBe(4736);
    expect(p.mensualConIvaCentavos).toBe(34336);
    expect(p.anualCentavos).toBe(296000);
    expect(p.cotizar).toBe(false);
  });

  it("más de 100 personas se cotiza", () => {
    expect(precioMensual(101).cotizar).toBe(true);
    expect(precioMensual(100).cotizar).toBe(false);
  });

  it("formatea pesos", () => {
    expect(pesos(137000)).toBe("$1,370");
    expect(pesos(16240)).toBe("$162.40");
  });
});
