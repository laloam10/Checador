# Campaña de lanzamiento en Meta (Facebook e Instagram)

Piezas de la campaña «Checador · Lanzamiento · dic 2026» (antes «ene 2027») (borrador en la cuenta publicitaria de Jemba).
Se generan con `node docs/marketing/anuncios/generar.cjs` a partir de las capturas del manual (empresa de
ejemplo, sin datos reales) y de los fondos de `fondos/` (generados con nano banana pro en KIE AI; personas y
negocios ficticios, sin marcas). Salen en `apps/web/public/anuncios/`, que la app sirve sin sesión en
`https://checador.jemba.mx/anuncios/<archivo>.png` para que Meta las descargue. Sin promesas de «cumplimiento garantizado» (CLAUDE.md).

| Anuncio | Piezas | Texto principal |
|---|---|---|
| 1. La ley | `1-ley-4x5.png` (feed), `1-ley-9x16.png` (historias y reels) | Desde 2026 la ley pide registrar electrónicamente la jornada de tu personal (art. 132, fr. XXXIV LFT). Con Checador tu equipo checa desde su celular o en una tableta, y tú ves horas y tiempo extra al momento. Desde $180 al mes hasta 5 personas. |
| 2. Sin aparatos | `2-carrusel-1.png` a `2-carrusel-4.png` (1:1) | ¿Todavía con lista en papel o reloj checador? Tu personal checa desde su celular; quien no tiene, en una tableta con su número y PIN. Nada que comprar ni instalar. |
| 3. Respaldo | `3-respaldo-4x5.png`, `3-respaldo-9x16.png` | Cada semana tu personal revisa y confirma sus horas. Registros que no se pueden alterar y un acuerdo firmado por ambas partes: orden en tu nómina y respaldo si hay una diferencia. |
| 4. Precio | `4-precio-4x5.png` (cocina de fonda) | 20 personas por $460 al mes, más IVA; tramos de `apps/web/lib/precios.ts`. «Si te registras en diciembre, no pagas nada hasta el 15 de enero» (docs/cobro.md §5: `activar_cobro(14)` el 1 de enero). |
| 5. Prueba | `5-prueba-4x5.png` (oficina de la dueña) | Tu trabajador confirma sus horas cada semana; nada se borra. Al patrón le toca probar la jornada en juicio (LFT art. 784, fr. VIII; docs/analisis-legal.md §5.2). Sin amenazas de multas. |

Campaña: objetivo Clientes potenciales con formulario instantáneo; Guadalajara (25 km), León (20 km), Colima,
Puerto Vallarta (15 km) y Ciudad Guzmán (10 km); 25 años o más (sugerencia 28–60, público Advantage+);
ubicaciones Advantage+; MX$50 al día; inicio 16 de diciembre de 2026 a las 9:00 (adelantado el 2026-12-15; antes 5 de enero de 2027).

## En Meta (cuenta publicitaria Jemba)

Publicada el 2026-12-15 (inicio 2026-12-16 09:00) con los anuncios 1, 2, 4 y 5. El 3 se quedó en borrador sin publicar: repite el mensaje del 5 y el presupuesto (MX$50 al día) no alcanza para cinco anuncios. El 1 de enero hay que cambiar el texto del 4 («Si te registras en diciembre…»; recordatorio del 31 de diciembre).

| Objeto | ID |
|---|---|
| Campaña «Checador · Lanzamiento · dic 2026» (clientes potenciales, MX$50 al día, inicio 2026-12-16 09:00) | 120250900674060296 |
| Conjunto «Occidente · 5 ciudades · formulario» | 120250900674450296 |
| Anuncio «1 · La ley · oficina contable» | 120250900950980296 |
| Anuncio «2 · Sin aparatos · carrusel» | 120250900951550296 |
| Anuncio «3 · Respaldo · gasolinera» | 120250900951200296 |
| Anuncio «4 · Precio 20 personas · cocina» (creativo 1154939627257005) | 120250911595630296 |
| Anuncio «5 · Prueba en juicio · oficina» (creativo 1058749640578464) | 120250911596050296 |
| Formulario instantáneo «Checador · Contacto» | 967936832936318 |

- Botón «Más información» que abre el formulario. Mejoras automáticas de Advantage+ creativo apagadas (Meta no
  modifica las imágenes). Sin declaración de contenido generado con IA (decisión del usuario).
- Las piezas 4 y 5 se subieron directo a la biblioteca de la cuenta (sin pasar por checador.jemba.mx). Generar solo
  algunas: `node docs/marketing/anuncios/generar.cjs 4-precio 5-prueba`.
- Las versiones 9:16 (`*-9x16.png`) no se usan todavía: el conector solo crea anuncios con formulario de una imagen;
  Meta adapta la de 4:5 a historias y reels.
- Los contactos llegan a Meta Business Suite → Clientes potenciales. Atenderlos por WhatsApp en menos de una hora.
