import { describe, expect, it } from "vitest";
import { pesos, precioMensual } from "./precios";

describe("precioMensual", () => {
  const casos: [number, number][] = [
    [0, 18000], [1, 18000], [5, 18000], [6, 20400], [10, 30000], [11, 31800], [20, 48000],
    [30, 66000], [31, 67500], [40, 81000], [50, 96000], [51, 96900], [100, 141000],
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
    expect(p.mensualCentavos).toBe(33600);
    expect(p.ivaCentavos).toBe(5376);
    expect(p.mensualConIvaCentavos).toBe(38976);
    expect(p.anualCentavos).toBe(336000);
    expect(p.cotizar).toBe(false);
  });

  it("más de 100 personas se cotiza", () => {
    expect(precioMensual(101).cotizar).toBe(true);
    expect(precioMensual(100).cotizar).toBe(false);
  });

  it("formatea pesos", () => {
    expect(pesos(141000)).toBe("$1,410");
    expect(pesos(20880)).toBe("$208.80");
  });
});
