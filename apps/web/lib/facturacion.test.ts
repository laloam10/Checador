import { describe, expect, it } from "vitest";
import { CAMPO_REGIMEN, REGIMENES_FISCALES, campoRegimenFiscal, regimenDeSesion } from "./facturacion";

describe("régimen fiscal en la página de pago", () => {
  it("el campo cumple los límites de Stripe (clave alfanumérica, etiqueta ≤ 50, opciones ≤ 100 caracteres)", () => {
    const c = campoRegimenFiscal();
    expect(c.key).toMatch(/^[a-z0-9]+$/i);
    expect(c.label.custom.length).toBeLessThanOrEqual(50);
    expect(c.optional).toBe(true);
    expect(c.dropdown.options).toHaveLength(REGIMENES_FISCALES.length);
    for (const o of c.dropdown.options) {
      expect(o.label.length).toBeLessThanOrEqual(100);
      expect(o.value).toMatch(/^\d{3}$/);
    }
  });

  it("lee el régimen elegido y descarta claves fuera del catálogo", () => {
    expect(regimenDeSesion([{ key: CAMPO_REGIMEN, dropdown: { value: "626" } }])).toEqual({ clave: "626", nombre: "Régimen Simplificado de Confianza" });
    expect(regimenDeSesion([{ key: CAMPO_REGIMEN, dropdown: { value: "999" } }])).toBeNull();
    expect(regimenDeSesion([{ key: CAMPO_REGIMEN, dropdown: { value: null } }])).toBeNull();
    expect(regimenDeSesion([])).toBeNull();
    expect(regimenDeSesion(null)).toBeNull();
  });
});
