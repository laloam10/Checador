/**
 * Datos para la factura (CFDI 4.0) que Jemba emite a mano mientras integra un proveedor de facturación
 * (términos 6.5; decisión del 2026-12-02). Stripe ya pide RFC, nombre y dirección (con código postal) al
 * contratar; el régimen fiscal se pide con un campo de la página de pago y se guarda en el cliente de Stripe
 * (metadatos regimen_fiscal y regimen_fiscal_nombre), junto a lo demás.
 *
 * Catálogo c_RegimenFiscal del SAT, solo los regímenes de quien contrata un servicio para su negocio.
 */
export const REGIMENES_FISCALES = [
  { clave: "601", nombre: "General de Ley Personas Morales" },
  { clave: "603", nombre: "Personas Morales con Fines no Lucrativos" },
  { clave: "606", nombre: "Arrendamiento" },
  { clave: "612", nombre: "Personas Físicas con Actividades Empresariales y Profesionales" },
  { clave: "620", nombre: "Sociedades Cooperativas de Producción que optan por diferir sus ingresos" },
  { clave: "621", nombre: "Incorporación Fiscal" },
  { clave: "622", nombre: "Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras" },
  { clave: "623", nombre: "Opcional para Grupos de Sociedades" },
  { clave: "624", nombre: "Coordinados" },
  { clave: "625", nombre: "Actividades Empresariales con ingresos a través de Plataformas Tecnológicas" },
  { clave: "626", nombre: "Régimen Simplificado de Confianza" },
] as const;

/** Clave del campo en la página de pago de Stripe (solo letras y números). */
export const CAMPO_REGIMEN = "regimenfiscal";

export function regimenFiscal(clave: string | null | undefined) {
  return REGIMENES_FISCALES.find((r) => r.clave === clave) ?? null;
}

/** Campo de la página de pago: lista del catálogo, opcional (sin datos fiscales va en la factura global). */
export function campoRegimenFiscal() {
  return {
    key: CAMPO_REGIMEN,
    label: { type: "custom" as const, custom: "Régimen fiscal (para tu factura)" },
    type: "dropdown" as const,
    optional: true,
    dropdown: { options: REGIMENES_FISCALES.map((r) => ({ label: `${r.clave} · ${r.nombre}`.slice(0, 100), value: r.clave })) },
  };
}

/** Régimen elegido en una sesión de pago completada (null si no eligió o la clave no es del catálogo). */
export function regimenDeSesion(campos: { key: string; dropdown?: { value?: string | null } | null }[] | null | undefined) {
  return regimenFiscal(campos?.find((c) => c.key === CAMPO_REGIMEN)?.dropdown?.value);
}
