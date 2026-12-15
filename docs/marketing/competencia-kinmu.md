# Kinmu frente a Checador

Revisión del 15 de diciembre de 2026. Fuentes: kinmu.app/mx (inicio, funcionalidades, casos de uso, comparativas, herramientas, blog y novedades), su `llms.txt`, la Biblioteca de Anuncios de Meta (México) y la cuenta de Instagram de Jemba.

## Quién es

- **Empresa:** Kinmu Digital S.L., de España (la app de Android figura a nombre de okbes estudio interactivo s.l., Alcobendas).
- **Producto:** genérico para 15 países. Está traducido y adaptado a cada uno, pero el núcleo es el mismo; su fuerte es España, donde el registro horario es obligatorio desde 2019.
- **Precio en México:** $49 MXN por usuario activo al mes, más impuestos.
  - El primer usuario es gratis y no hay mínimo de usuarios.
  - Se paga mes a mes, con 15 días de prueba y sin tarjeta.
- **Lo que no hace, a propósito:** biometría, rastreo GPS continuo y monitoreo de pantalla.

## Funciones: qué tiene Kinmu que nosotros no

Ordenadas por cuánto pesan para vender a una PyME mexicana de 5 a 50 personas en enero de 2027, no por lo vistosas que sean.

| Función de Kinmu | ¿La tenemos? | Prioridad | Comentario |
|---|---|---|---|
| Vacaciones, permisos e incapacidades, con saldos y aprobación | No | **Alta** | Es lo segundo que pide un dueño después de la checada. Con la ley de vacaciones dignas (art. 76 LFT) hay saldos que calcular. Además, una ausencia aprobada explica un día sin checadas en el registro. |
| Apps en App Store y Google Play | No (PWA) | **Alta** | Es confianza, no una función: el dueño busca «checador» en la tienda. El plan ya existe (`docs/plan-app-movil.md`). |
| Checada con QR en la entrada | No | Media | Barato de hacer: un QR por centro que abre la app ya identificada. Es una forma de probar presencia sin pedir la ubicación. |
| Rol de turnos (en Kinmu, en beta) | No (solo horarios fijos) | Media | Pesa en restaurantes, gasolineras y tiendas con turnos rotativos, justo los giros de nuestra campaña. |
| Aviso al dueño si alguien no checa 15 min después de su hora | A medias | Media | El tablero ya marca a quien no ha llegado (`lib/panel.ts`), pero no manda aviso. Es barato: ya hay horarios y avisos push. |
| Precio para negocios de 1 a 4 personas | Más caro | Media | Kinmu cobra $0 con 1 persona, $98 con 3 y $147 con 4; nosotros, $180 fijo. A partir de 5 personas somos más baratos (ver precios). |
| Calendario de equipo / home office | No | Baja | Útil en oficinas; no es nuestro nicho principal. |
| Banco de horas | No | Baja | Tiene riesgo legal en México (la compensación de horas extra con tiempo es discutible). No conviene copiarlo sin opinión del abogado. |
| API, webhooks y conexión MCP con asistentes de IA | No | Baja | Para nuestro cliente vale más una exportación con el formato de CONTPAQi o Aspel que una API. |
| Asistente de IA dentro de la app | No | Baja en producto, alta en marketing | Jemba ya vende asistentes de IA. Un «pregúntale a Checador quién no ha llegado» sería coherente con la marca, pero no es lo que decide la compra. |
| 11 idiomas | No | Ninguna | No aplica. |

Ambos tenemos: celular, kiosco con PIN, ubicación solo al checar, checada sin conexión, exportación a Excel y varios centros de trabajo.

## Funciones: qué tenemos nosotros que Kinmu no dice tener

Esto es lo que hay que gritar en marketing, porque Kinmu no puede copiarlo rápido sin rehacer su núcleo para México:

1. **Acuerdo de registro firmado por cada trabajador.** La fr. XXXIV habla de un registro acordado; Kinmu no lo menciona.
2. **Conformidad semanal del trabajador, con objeciones y corrección.** Es la mejor defensa en un juicio: el registro no lo dice solo el patrón.
3. **Bitácora en la que nada se borra, con verificación de integridad.** Kinmu vende «registros editables con trazabilidad». Para un juicio laboral (art. 804), nuestro modelo es más fuerte.
4. **Tiempo extra calculado conforme a la LFT, semana por semana**: doble y triple frente al máximo de 48 horas. Kinmu tiene una calculadora en su web y un banco de horas genérico en el producto.
5. **Producto y soporte mexicanos.** Kinmu paga sus anuncios en euros y su blog mexicano todavía mezcla comparativas con «fuentes oficiales de España».

## Precios

Comparación por tamaño de equipo, al mes y sin IVA.

| Personas | Kinmu ($49, primera gratis) | Checador | Diferencia |
|---|---|---|---|
| 1 | $0 | $180 | Kinmu gana |
| 3 | $98 | $180 | Kinmu gana |
| 5 | $196 | $180 | Empate |
| 10 | $441 | $280 | −37 % |
| 20 | $931 | $460 | −51 % |
| 50 | $2,401 | $940 | −61 % |
| 100 | $4,851 | $1,390 | −71 % |

A partir de 10 personas costamos la mitad o menos. Eso debería ir en un anuncio. Para 1 a 4 personas, Kinmu es más barato y además tiene el gancho de «el primero es gratis».

## Cómo se dan a conocer

| | Kinmu | Checador / Jemba |
|---|---|---|
| Cuentas propias del producto | Instagram @kinmu_mx, Facebook, LinkedIn, YouTube | Ninguna; usamos las de Jemba |
| Publicaciones sobre el producto | Cuenta dedicada a México | Ninguna: las últimas 25 de Jemba hablan del asistente de IA, casi todas sin un solo «me gusta» |
| Anuncios en Meta (México) | **8 activos desde el 14-dic**, uno por giro (obra, equipo en ruta, rol de turnos, celular como checador) más urgencia («listo para 2027») y oferta («15 días gratis, sin tarjeta») | 3 en borrador; arrancan el 5-ene, a $50 al día, en 5 ciudades |
| Contenido para buscadores | ~25 artículos en el blog mexicano, 6 herramientas gratis y 5 comparativas contra Buk, Runa, Factorial, GeoVictoria y Worky | Landing y guía rápida |
| Buscadores de IA | Tiene `llms.txt` y botones «Pregúntale a tu IA» con la pregunta ya escrita | Nada |
| Prueba social | Ninguna verificable (sin logos ni testimonios en la página de México) | Ninguna |
| Tono | Miedo y urgencia: multas de 250 a 5,000 UMA, «Excel no sirve», la obligación aplica «a todas, incluidas microempresas» | Honesto y probatorio, sin amenazas |

### Las 6 herramientas gratis de Kinmu

- verificador del registro de jornada;
- calculadora de horas extra 2026–2030;
- formato imprimible de checador;
- calculadora de vacaciones;
- calendario de descansos obligatorios 2027;
- días hábiles entre fechas.

### Sus ventajas

- Están en el mercado **ahora**, en la ventana de decisión (diciembre).
- Tienen un motor de contenido que les trae tráfico gratis durante años.
- Segmentan por giro.
- El precio es fácil de entender.

### Sus desventajas

- Afirman cosas que todavía no se saben. Quién está obligado lo definen las disposiciones de la STPS, que aún no se publican; la multa del art. 994 IV Bis aplica a la persona empleadora «obligada».
- Su producto no tiene las piezas probatorias mexicanas.
- Son una marca extranjera, sin presencia local visible.
- No tienen prueba social.

### Nuestras ventajas

- Producto más fuerte para un juicio y más barato desde 10 personas.
- Anuncios con fotos de negocios mexicanos.
- Un formulario de prospectos que no obliga a registrarse.
- Una oferta de lanzamiento que nadie más tiene: gratis hasta el 31 de diciembre, más 14 días.

### Nuestras desventajas

- Presencia orgánica de cero.
- La campaña arranca tarde.
- Sin contenido para buscadores.
- Sin prueba social.
- Sin cuenta propia del producto.

### El ruido del mercado

En la Biblioteca de Anuncios hay unos 133 anuncios activos en México con «reloj checador 2027». Por ejemplo:

- Qsoft, con 13 variantes;
- Orionis, a $69 por colaborador;
- Walcom, desde $60 al mes;
- MH Optitax, con 15 días gratis;
- Rubiko/Ticko, para empresas de 5 a 99 empleados.

El precio por persona ya no distingue a nadie. Lo que distingue es **la prueba en juicio** y **el precio con 10 a 50 personas**.

## Recomendaciones

### Redes y adquisición, en orden

1. **Adelantar la campaña de Meta a esta semana en vez del 5 de enero.** La decisión se toma en diciembre y Kinmu ya está corriendo.
   - Oferta: «Regístrate hoy y no pagas nada hasta el 15 de enero».
   - Riesgo: hay que contestar los prospectos en diciembre.
2. **Un cuarto anuncio de precio:** «20 personas por $460 al mes», contra los $69–$90 por persona de la competencia. Es concreto y verificable.
3. **Un anuncio de prueba en juicio**, con el ángulo que Kinmu no puede usar: «Tu trabajador confirma sus horas cada semana. Nada se borra.» Sin amenazar con multas.
4. **Publicaciones del Checador en Instagram y Facebook de Jemba**, tres por semana en diciembre y enero, más una publicación fija. No recomiendo una cuenta nueva todavía: empezaría en cero seguidores y los anuncios no la necesitan.
5. **Dos herramientas gratis en jemba.mx**, ya resueltas por el motor `packages/jornada`:
   - calculadora de tiempo extra (doble, triple y 48 horas);
   - verificador «¿tu registro sirve como prueba?».

   Son el imán de búsquedas que hoy le da tráfico a Kinmu.
6. **`llms.txt` en jemba.mx** y una página «Checador frente a otras opciones» con datos verificables. Es barato y cuenta para ChatGPT, Gemini y Perplexity.
7. **Tres testimonios reales** de los primeros clientes en cuanto existan. Ningún competidor revisado tiene prueba social.

### Producto, en orden

1. Vacaciones y ausencias (art. 76 LFT), con saldos y aprobación.
2. Publicar la app en las tiendas (plan existente).
3. Checada con QR por centro de trabajo.
4. Aviso push al dueño cuando alguien no checa (el tablero ya lo muestra; falta el aviso).
5. Rol de turnos rotativos.
6. Revisar el precio de 1 a 4 personas. Por ejemplo, un plan de $99 hasta 3 personas, o quedarse fuera de ese segmento a propósito.

### Lo que no conviene copiar

- **Las amenazas de multa.** Contradicen nuestro análisis legal y nuestros términos.
- **El banco de horas,** sin opinión legal.
- **Los 11 idiomas y la API,** porque no los pide nuestro cliente.
