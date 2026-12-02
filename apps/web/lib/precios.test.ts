import { describe, expect, it } from "vitest";
import { pesos, precioMensual } from "./precios";

describe("precioMensual", () => {
  const casos: [number, number][] = [
    [0, 18000], [1, 18000], [5, 18000], [6, 20000], [10, 28000], [11, 29800], [20, 46000],
    [30, 64000], [31, 65500], [40, 79000], [50, 94000], [51, 94900], [100, 139000],
  ];
  it.each(casos)("%i personas cuestan %i centavos al mes", (personas, centavos) => {
    expect(precioMensual(personas).mensualCentavos).toBe(centavos);
  });

  it("agregar a una persona nunca cuesta más de $20 (sin saltos)", () => {
    for (let n = 1; n <= 100; n++) {
      const diferencia = precioMensual(n).mensualCentavos - precioMensual(n - 1).mensualCentavos;
      expect(diferencia).toBeLessThanOrEqual(2000);
      expect(diferencia).toBeGreaterThanOrEqual(0);
    }
  });

  it("desglosa por tramo, calcula el IVA y el año cuesta 10 meses", () => {
    const p = precioMensual(12);
    expect(p.renglones).toEqual([
      { desde: 6, hasta: 10, personas: 5, porPersonaCentavos: 2000, subtotalCentavos: 10000 },
      { desde: 11, hasta: 30, personas: 2, porPersonaCentavos: 1800, subtotalCentavos: 3600 },
    ]);
    expect(p.mensualCentavos).toBe(31600);
    expect(p.ivaCentavos).toBe(5056);
    expect(p.mensualConIvaCentavos).toBe(36656);
    expect(p.anualCentavos).toBe(316000);
    expect(p.cotizar).toBe(false);
  });

  it("más de 100 personas se cotiza", () => {
    expect(precioMensual(101).cotizar).toBe(true);
    expect(precioMensual(100).cotizar).toBe(false);
  });

  it("formatea pesos", () => {
    expect(pesos(139000)).toBe("$1,390");
    expect(pesos(20880)).toBe("$208.80");
  });
});
