# Cobro y licenciamiento

Decisión del 2026-11-26: suscripción mensual con **precio escalonado por persona trabajadora
activa**, sin saltos entre planes. El cálculo vive en `apps/web/lib/precios.ts` (con pruebas).

## Precio

| Personas activas | Precio por persona en ese tramo |
|---|---|
| Hasta 5 | $180 al mes, fijo |
| De la 6.ª a la 10.ª | $20 |
| De la 11.ª a la 30.ª | $18 |
| De la 31.ª a la 50.ª | $15 |
| De la 51.ª a la 100.ª | $9 |
| Más de 100 | Cotización (ventas) |

Cada tramo solo se aplica a las personas que caen en él, como los impuestos: agregar a una
persona nunca cuesta más de $20. Ejemplos: 5 personas $180, 10 personas $280, 20 personas $460,
30 personas $640, 50 personas $940, 100 personas $1,390. Precios **más IVA** (se muestra también el total con IVA).

Precios del 2026-12-02, tras comparar con la competencia directa (Checaíto, Chato, ChecadorPro, Fichio, CheckONOFF):
con 5 personas, $180 queda debajo de los checadores por WhatsApp para micronegocios (Checaíto $199, Chato $250); con
10, un poco arriba ($280); de 30 personas en adelante, entre 10 % y 45 % debajo de Chato y en la mitad de Fichio y
CheckONOFF. La base pasó de $140 a $180 y el tramo de 6 a 10 de $24 a $20 el mismo día (decisiones del usuario). Antes: $199 hasta 2 personas, $50 de la 3.ª a
la 10.ª, $30 de la 11.ª a la 40.ª y cotización desde 41 (ningún cliente pagó con esos precios: el cobro seguía apagado
en producción).

- **Anual:** 10 meses (2 de regalo).
- **Prueba:** 14 días con todas las funciones, sin tarjeta. Empieza al crear la empresa (antes 30; cambio del 2026-11-26, migración `20261202000001`).
- **Un solo plan:** todas las funciones para todos; el precio solo depende de cuántas personas.
- **Quién cuenta:** personas trabajadoras dadas de alta y sin baja. Dueño, administradores,
  supervisores y kioscos son ilimitados y sin costo.
- **Altas y bajas a mitad del periodo:** el siguiente cobro se ajusta por los días (prorrateo).

Por qué así y no paquetes cerrados: con paquetes (p. ej., $599 de 6 a 10 y $1,499 de 11 a 40),
pasar de 10 a 11 personas costaba $900 más al mes. Eso empuja al cliente a no registrar a
algunas personas, que es justo el incumplimiento que Checador ayuda a evitar.

## Fases

1. **Estado y prueba (hecha).** Tabla `suscripciones` (migración `20261201000001`), prueba de 14
   días automática y sección **Configuración → Suscripción** con el estado y el precio de ese mes
   con su desglose. No restringe nada.
2. **Pago en línea (hecho en modo de prueba, 2026-11-27; factura pendiente).** Stripe Billing con precio por tramos
   (`tiers_mode=graduated`), cantidad = personas activas, prorrateo y portal del cliente. Un
   aviso de Stripe (pago cobrado, fallido, cancelado) actualiza `suscripciones` con el secreto
   del servicio `cobro` (como WhatsApp y avisos; nunca la llave `service_role`) y pide el CFDI 4.0
   a un PAC por API, con los datos fiscales que el cliente capture en Configuración.
   Hecho: producto y precios en Stripe (`scripts/stripe-configurar.mjs`), contratar con tarjeta (con la prueba, el
   primer cobro llega al terminar), portal del cliente, ajuste de personas con prorrateo en cada alta o baja y la
   ruta `/api/stripe/webhook` (migración `20261203000001`; prueba `apps/web/e2e/cobro.e2e.mjs`). Activarlo en
   pruebas: `docs/publicacion.md` §1.14. Falta: el CFDI (PAC por elegir) y, para producción, activar la cuenta de
   Stripe y publicar términos del servicio y aviso de privacidad.
3. **Restricciones por falta de pago (hecha, 2026-11-28; migración `20261204000001`).**

   | Situación | Qué pasa |
   |---|---|
   | Pago fallido, días 1 a 15 | Todo funciona; aviso en el panel; el proveedor reintenta el cobro |
   | Más de 15 días sin pagar | Panel en solo lectura: sin altas ni correcciones |
   | Más de 30 días sin pagar | Se dejan de registrar checadas (kiosco, app y WhatsApp lo dicen) |
   | Siempre, incluso cancelada | La empresa puede exportar y cada persona consulta sus registros |

   Los registros son prueba para ambas partes; nunca se retienen para presionar el pago. Esta
   política debe ir en los términos del servicio y revisarla un abogado.

   Cómo está hecha:
   - Las aplica la base de datos con disparadores en `eventos`, `trabajadores` y `acuerdos`, así que valen por
     cualquier vía (panel, app, kiosco y WhatsApp). `situacion_cobro()` dice el nivel y las fechas de cada etapa.
   - **Solo lectura:** sin altas, sin deshacer bajas, sin capturas ni correcciones del panel y sin generar acuerdos.
     Siempre se permite: dar de baja, configurar, exportar, consultar, dar conformidad y firmar un acuerdo ya generado.
   - **Suspendida:** además, no se registran checadas; la app, el kiosco y WhatsApp dicen el motivo. Una checada hecha
     **sin conexión antes** de la suspensión se acepta aunque llegue después (no se pierde un registro real).
   - **Cancelada:** suspendida desde que Stripe la cancela (al terminar el periodo pagado).
   - **Prueba terminada sin tarjeta** (decisión del 2026-11-28, migraciones `20261205000001` y `20261206000001`):
     aviso el primer día, solo lectura desde el día siguiente y suspendida a los 7 días del fin de la prueba. Con
     tarjeta registrada no hay restricción; Stripe cobra al terminar.
   - El panel muestra un aviso en todas sus páginas con lo que pasa y la fecha de la siguiente etapa.
   - Pruebas: `supabase/tests/108_falta_de_pago.sql` y el paso 6 de `apps/web/e2e/cobro.e2e.mjs`.

4. **Conservación después de terminar y avisos a los clientes (hecha, 2026-11-28; migración `20261208000001`).**

   **Conservación (términos 7.2 y 9.3; LFT art. 804).** Una empresa suspendida (cancelada, prueba terminada sin
   pago o más de 30 días sin pagar) conserva la consulta y la exportación durante **12 meses desde la
   suspensión**. `situacion_cobro()` agrega `conservar_hasta` y el panel lo dice en el aviso de cobro. Si vuelve
   a contratar, el plazo desaparece.
   - **Aviso de borrado:** `enviar_avisos_borrado()` corre a diario (pg_cron, 10:40 hora del centro) y manda un
     correo a cada propietario 30 días antes de `conservar_hasta`, con el enlace a Exportar. Si el envío falla, se
     reintenta al día siguiente. Cada envío queda en `correos_clientes` (no se lee desde la API).
   - **El borrado es manual.** Nunca se borra solo: la bitácora es de solo inserción y antes hay que revisar que no
     exista una obligación de conservar (juicio laboral, inspección). En el editor SQL de Supabase:

     ```sql
     select * from public.empresas_por_borrar();
     ```

     Una empresa se puede borrar solo si `lista_para_borrar` es verdadero: venció el plazo **y** el aviso se
     entregó hace al menos 30 días (si el aviso salió tarde, `borrar_desde` se recorre). El procedimiento de
     borrado (o anonimización) de una empresa todavía no está escrito: el primer caso no llegará antes de
     ~13 meses después de la primera cancelación en producción (ver docs/pendientes.md).

   **Avisos de cambios de precio, términos o aviso de privacidad (términos 6.6 y 15).** Los publica Jemba desde
   el editor SQL. Primero, sin enviar, para ver a cuántos llega y un ejemplo del correo:

   ```sql
   select public.avisar_cambio_a_clientes('precio', '2027-03-01',
     'La persona adicional del tramo 3 a 10 pasa de $50 a $55 al mes, más IVA.', 'https://jemba.mx/checador');
   ```

   Si el ejemplo está bien, la misma llamada con `p_enviar => true` (quinto argumento `true`) registra el aviso y
   manda los correos. Reglas:
   - `tipo`: `precio`, `terminos` o `privacidad`. La fecha debe ser **al menos 30 días después de hoy** (la función
     rechaza una fecha más cercana).
   - Llega a los propietarios de las empresas en prueba, activas o con pago vencido (las canceladas no).
   - El panel lo muestra a propietarios y administradores hasta el día en que entra en vigor.
   - El aviso no se puede editar ni borrar (es la prueba de que se avisó). Si tiene un error, publica uno nuevo que
     lo corrija.
   - Una hora después, revisa las entregas: `select estado, count(*) from correos_clientes where aviso_cambio_id = <id> group by 1`.
   - Un cambio de precio también hay que hacerlo en Stripe (precio nuevo) y en `apps/web/lib/precios.ts`; un cambio de
     términos, en `apps/web/content/legal/` con versión nueva (el panel pedirá aceptarla).
   - Pruebas: `supabase/tests/110_conservacion_y_avisos.sql` y `apps/web/e2e/conservacion.e2e.mjs`.

5. **Interruptor del cobro (hecho, 2026-11-27; migración `20261209000001`).** Las reglas de cobro (prueba que
   termina, falta de pago, conservación y aviso de borrado) solo aplican con el cobro **encendido**. Apagado,
   ninguna empresa tiene restricciones y Configuración → Suscripción dice «Sin costo por ahora» con el precio de
   referencia, sin días de prueba ni botón de contratar. Sirve para tener la versión con cobro en producción antes
   de que Stripe esté activo.
   - Valor inicial: encendido donde ya hay suscripciones de Stripe (checador-pruebas y el Supabase local),
     **apagado en producción**.
   - Encenderlo (en el editor SQL de producción, el día que Stripe esté en modo real y configurado según
     `docs/publicacion.md` §1.14):

     ```sql
     select public.activar_cobro();      -- 30 días de prueba desde hoy a quien esté en prueba sin tarjeta
     ```

     Acepta otro número de días (mínimo 14). Sin esa extensión, las pruebas que «vencieron» con el cobro apagado
     pasarían a solo lectura en cuanto se encienda.
   - Antes de encenderlo, avisa a los clientes con al menos 30 días: `avisar_cambio_a_clientes('precio', …)`.
   - **Fecha decidida (2026-12-02):** sin costo todo diciembre de 2026; el cobro se enciende el **1 de enero de
     2027** con `select public.activar_cobro(14);` (14 días de prueba desde ese día a quien no tenga tarjeta: primer
     cobro o solo lectura a partir del 15 de enero). Términos, cláusula 5.5. El aviso de 30 días tenía que salir a más
     tardar el 2 de diciembre de 2026 (hora del centro de México).
   - Emergencia (por ejemplo, Stripe caído): `select public.desactivar_cobro();` quita todas las restricciones.
   - Pruebas: `supabase/tests/111_interruptor_cobro.sql` y el paso 3 de `apps/web/e2e/conservacion.e2e.mjs`.

6. **Licencia interna (hecha, 2026-12-01; migración `20261210000001`).** La empresa de Jemba, creadora del sistema,
   usa Checador en producción sin cobro y sin límite de personas. Es **por empresa**, no por dominio: una regla
   «todo @jemba.mx» daría licencia a cualquier empresa que alguien cree con ese correo. El dominio es un candado: solo
   se otorga a una empresa con un propietario @jemba.mx. La migración se la dio a la empresa de `hola@jemba.mx`.
   - Efecto: `situacion_cobro()` responde «ninguna» aunque el cobro esté encendido; no ve el botón de contratar (y el
     servidor no abre el pago aunque se intente); no recibe avisos de cambios de precio o términos; Configuración →
     Suscripción dice «Licencia interna».
   - Otorgarla o quitarla (editor SQL; quedan el motivo y la fecha en `suscripciones`):

     ```sql
     select public.otorgar_licencia_interna('<empresa_id>', 'Motivo');
     select public.quitar_licencia_interna('<empresa_id>');
     ```
   - Pruebas: `supabase/tests/112_licencia_interna.sql`.

## Factura (CFDI)

Decisión del 2026-12-02: al principio Jemba emite los CFDI **a mano** (términos 6.5: dentro de [3] días hábiles de
cada pago; factura global para quien no dé sus datos) mientras elige un proveedor de facturación para integrarlo.

- La página de pago pide, si el cliente marca que compra como empresa, el **RFC** y la **dirección** (con código postal)
  y, con un campo opcional, el **régimen fiscal** (catálogo del SAT, `apps/web/lib/facturacion.ts`). Con el aviso
  `checkout.session.completed`, la app guarda el régimen en los metadatos del cliente de Stripe (`regimen_fiscal`,
  `regimen_fiscal_nombre`). Así, en Stripe → Clientes, cada cliente tiene todos los datos de su factura.
- Cada pago: Stripe → Pagos (o el correo de Stripe por pago recibido) → abrir el cliente → emitir el CFDI con esos datos.
  Uso del CFDI: por definir con el contador (normalmente G03, gastos en general).
- Si un cliente cambia sus datos fiscales, los manda por correo y se actualizan a mano en Stripe.
- Prueba: `apps/web/e2e/cobro.e2e.mjs` (pasos 2 y 3b) y `apps/web/lib/facturacion.test.ts`.

## Pendientes de decisión

- **Desde cuándo corren los 12 meses:** hoy, desde la suspensión, también por falta de pago. La cláusula 9.3 dice
  «después de que termine la suscripción»; una suspensión por falta de pago no es una terminación. Si el abogado lo
  ve así, conviene que los términos digan que la suspensión de más de [N] días termina el contrato.

- **Suspender las checadas a los 30 días:** pregunta abierta para el abogado (nota 3 de los términos).

- PAC para los CFDI (¿el que ya se usa en la empresa?).
- Contacto de ventas para más de 100 personas (hoy la app enlaza a jemba.mx).
- Comisiones de Stripe y del PAC: confirmarlas antes de fijar los precios definitivos.
