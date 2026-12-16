-- =============================================================================
-- Pruebas del reporte periódico por correo (migración 20261218000001). Simula Vault y pg_net
-- dentro de una transacción, como 115.
-- =============================================================================
\set QUIET on
\pset tuples_only on
\pset format unaligned

\set u_rprop  '00000000-0000-0000-0000-00000000011d'
\set u_radmin '00000000-0000-0000-0000-00000000011e'
\set u_rana   '00000000-0000-0000-0000-00000000011f'
\set u_rsup   '00000000-0000-0000-0000-000000000120'

\echo '--- Periodo que toca enviar (hora local de la empresa)'
select tests.afirmar((select (desde, hasta) = ('2026-12-07'::date, '2026-12-13'::date)
                        from public._reporte_periodo('semanal', '2026-12-14 08:30')), 'semanal: el lunes desde las 8:00, la semana anterior');
select tests.afirmar(not exists (select 1 from public._reporte_periodo('semanal', '2026-12-14 07:59')), 'semanal: antes de las 8:00 todavía no');
select tests.afirmar(exists (select 1 from public._reporte_periodo('semanal', '2026-12-16 23:00')), 'semanal: hasta el miércoles, por si el programador falló');
select tests.afirmar(not exists (select 1 from public._reporte_periodo('semanal', '2026-12-17 09:00')), 'semanal: el jueves ya no (quien lo activa a media semana espera al lunes)');
select tests.afirmar((select (desde, hasta) = ('2026-11-01'::date, '2026-11-30'::date)
                        from public._reporte_periodo('mensual', '2026-12-01 08:00')), 'mensual: el día 1, el mes anterior');
select tests.afirmar((select (desde, hasta) = ('2026-12-01'::date, '2026-12-31'::date)
                        from public._reporte_periodo('mensual', '2027-01-01 09:00')), 'mensual: en enero, diciembre del año anterior');
select tests.afirmar(not exists (select 1 from public._reporte_periodo('mensual', '2026-12-04 09:00')), 'mensual: el día 4 ya no');
select tests.afirmar((select (desde, hasta) = ('2026-11-01'::date, '2026-11-30'::date)
                        from public._reporte_periodo('mensual', '2026-12-16 10:00', true)), 'la prueba usa el último periodo cerrado');
select tests.afirmar(not exists (select 1 from public._reporte_periodo('ninguno', '2026-12-14 09:00')), 'apagado no tiene periodo');

reset role;
insert into auth.users (id, email) values
  (:'u_rprop', 'dueno@reporte.mx'), (:'u_radmin', 'admin@reporte.mx'), (:'u_rana', 'ana@reporte.mx'), (:'u_rsup', 'super@reporte.mx');
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_rprop', false) \gset
select public.crear_empresa('Taller <Reporte>') as empresa_r \gset
insert into public.centros_trabajo (empresa_id, nombre, zona_horaria) values (:'empresa_r', 'Matriz', 'America/Mexico_City')
  returning id as centro_r \gset
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, email, fecha_ingreso)
  values (:'empresa_r', :'centro_r', 'Ana Festiva', 'r1', 'ana@reporte.mx', '2026-01-01') returning id as ana \gset
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, fecha_ingreso)
  values (:'empresa_r', :'centro_r', 'Beto Anulado', 'r2', '2026-01-01') returning id as beto \gset
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, fecha_ingreso, fecha_baja)
  values (:'empresa_r', :'centro_r', 'Ceci Baja', 'r3', '2026-01-01', '2026-11-10');
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, fecha_ingreso)
  values (:'empresa_r', :'centro_r', 'Dani Nuevo', 'r4', '2026-12-01');
-- Noviembre de 2026 en la hora del centro (UTC-6). El 16 es festivo (Revolución, art. 74 fr. VI).
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, motivo, hora_efectiva) values
  (:'empresa_r', :'ana', 'entrada', 'panel', 'Prueba', '2026-11-03 15:00+00'),
  (:'empresa_r', :'ana', 'entrada', 'panel', 'Prueba', '2026-11-16 15:00+00'),
  (:'empresa_r', :'ana', 'salida', 'panel', 'Prueba', '2026-11-16 23:00+00'),
  -- 30 de noviembre a las 23:00 locales (ya es 1 de diciembre en UTC): cuenta en noviembre.
  (:'empresa_r', :'ana', 'entrada', 'panel', 'Prueba', '2026-12-01 05:00+00'),
  -- 31 de octubre a las 23:30 locales: no cuenta.
  (:'empresa_r', :'ana', 'entrada', 'panel', 'Prueba', '2026-11-01 05:30+00');
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, motivo, hora_efectiva)
  values (:'empresa_r', :'beto', 'entrada', 'panel', 'Prueba', '2026-11-04 15:00+00') returning id as ev_beto \gset
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, motivo, hora_efectiva, corrige_evento_id)
  values (:'empresa_r', :'beto', 'anulacion', 'panel', 'Era de otra persona', '2026-11-04 15:00+00', :ev_beto);
-- Ana tiene su acuerdo firmado por ambas partes; Beto no.
insert into public.acuerdos (empresa_id, trabajador_id, version, contenido, dia_descanso)
  values (:'empresa_r', :'ana', 1, 'Acuerdo de prueba', 0) returning id as acuerdo \gset
insert into public.firmas_acuerdo (empresa_id, acuerdo_id, firmante) values (:'empresa_r', :'acuerdo', 'empleador');
reset role;
update public.trabajadores set user_id = :'u_rana' where id = :'ana';
insert into public.miembros (empresa_id, user_id, rol) values (:'empresa_r', :'u_radmin', 'admin'), (:'empresa_r', :'u_rsup', 'supervisor');
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_rana', false) \gset
insert into public.firmas_acuerdo (empresa_id, acuerdo_id, firmante) values (:'empresa_r', :'acuerdo', 'trabajador');
-- Ana objeta la semana del 2 de noviembre.
insert into public.conformidades (empresa_id, trabajador_id, periodo_inicio, periodo_fin, resumen, respuesta, comentario)
  values (:'empresa_r', :'ana', '2026-11-02', '2026-11-08', jsonb_build_object('semana', '2026-11-02', 'eventoIds', '[]'::jsonb), 'objeta', 'Salí más tarde');
reset role;

\echo '--- Lo que se cuenta'
select public._reporte_datos(:'empresa_r', '2026-11-01', '2026-11-30') as datos \gset
select tests.afirmar((:'datos'::jsonb ->> 'personas')::int = 3, 'personas activas en el periodo: sin quien entró después');
select tests.afirmar((:'datos'::jsonb ->> 'checadas')::int = 4, 'checadas del mes en hora local, sin la anulada');
select tests.afirmar(:'datos'::jsonb -> 'por_origen' = '{"panel": 4}'::jsonb, 'por origen');
select tests.afirmar((:'datos'::jsonb ->> 'sin_checadas')::int = 2
                     and :'datos'::jsonb -> 'sin_checadas_nombres' = '["Beto Anulado", "Ceci Baja"]'::jsonb,
  'quién no checó (una checada anulada no cuenta)');
select tests.afirmar(:'datos'::jsonb -> 'festivos' = '[{"fecha": "2026-11-16", "motivo": "Día de la Revolución (20 de noviembre)", "nombres": ["Ana Festiva"]}]'::jsonb,
  'festivo del periodo y quién checó entrada ese día');
select tests.afirmar((:'datos'::jsonb ->> 'semanas_esperadas')::int = 10 and (:'datos'::jsonb ->> 'semanas_respondidas')::int = 1,
  'semanas completas por persona activa (Ceci solo hasta su baja) y cuántas se revisaron');
select tests.afirmar((:'datos'::jsonb ->> 'objeciones_pendientes')::int = 1, 'objeción sin resolver');
select tests.afirmar((:'datos'::jsonb ->> 'sin_acuerdo')::int = 1 and :'datos'::jsonb -> 'sin_acuerdo_nombres' = '["Beto Anulado"]'::jsonb,
  'sin acuerdo firmado por ambas partes (no cuenta a quien ya causó baja)');
select tests.afirmar((public._reporte_datos(:'empresa_r', current_date - 1, current_date + 1) ->> 'ajustes')::int = 7,
  'ajustes del empleador se cuentan por la fecha en que se hicieron');

\echo '--- Texto'
select public._correo_reporte('Taller <Reporte>', 'dueno@reporte.mx', 'mensual', '2026-11-01', '2026-11-30', :'datos'::jsonb,
                              'Checador <avisos@ejemplo.mx>', 'https://checador.ejemplo.mx') as correo \gset
select tests.afirmar(:'correo'::jsonb ->> 'subject' = 'Reporte de noviembre 2026 · Taller <Reporte>', 'asunto');
select tests.afirmar(:'correo'::jsonb ->> 'html' like '%Taller &lt;Reporte&gt;%' and :'correo'::jsonb ->> 'html' not like '%Taller <Reporte>%',
  'el nombre de la empresa se escapa en el HTML');
select tests.afirmar(:'correo'::jsonb ->> 'html' like '%/panel/exportar?trabajador=todos&amp;desde=2026-11-01&amp;hasta=2026-11-30%',
  'botón a la exportación del periodo');
select tests.afirmar(:'correo'::jsonb ->> 'text' like '%El 16 de noviembre de 2026 fue día de descanso obligatorio (Día de la Revolución, 20 de noviembre) y checaron entrada: Ana Festiva.%arts. 74 y 75%',
  'festivo trabajado con su fundamento');
select tests.afirmar(:'correo'::jsonb ->> 'text' like '%4 checadas%' or :'correo'::jsonb ->> 'text' like '%Checadas registradas: 4 (4 capturadas en el panel)%',
  'cifras con su origen');
select tests.afirmar(:'correo'::jsonb ->> 'text' like '%1 objeción de una semana sin resolver: revísala en Objeciones.%'
                     and :'correo'::jsonb ->> 'text' like '%1 persona sin acuerdo de registro firmado por ambas partes: Beto Anulado%',
  'pendientes');
select tests.afirmar(:'correo'::jsonb ->> 'text' like '%Semanas revisadas por el personal: 1 de 10%', 'conformidades');

\echo '--- Envío'
select tests.afirmar((select reporte_correo = 'ninguno' from public.empresas where id = :'empresa_r'), 'apagado por omisión');
update public.empresas set reporte_correo = 'mensual' where id = :'empresa_r';
select tests.afirmar(public.enviar_reportes_correo('2026-12-01 15:00+00') = 0, 'sin Vault ni pg_net no se manda nada');
select tests.afirmar(not exists (select 1 from public.reportes_correo), 'ni se anota');

begin;
create schema vault;
create table vault.decrypted_secrets (name text, decrypted_secret text);
insert into vault.decrypted_secrets values
  ('checador_resend_llave', 're_prueba'), ('checador_url_app', 'https://checador.ejemplo.mx/'), ('checador_remitente', 'Checador <avisos@ejemplo.mx>');
create schema net;
create table net.enviados (id bigint generated always as identity primary key, url text, body jsonb, headers jsonb);
create table net._http_response (id bigint, status_code int, content text, error_msg text);
create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language sql as $$
  insert into net.enviados (url, body, headers) values (url, body, headers) returning id
$$;
select tests.afirmar(public.enviar_reportes_correo('2026-12-01 13:59+00') = 0, 'antes de las 8:00 locales no se manda');
select tests.afirmar(public.enviar_reportes_correo('2026-12-01 15:00+00') = 2, 'al propietario y al administrador');
select tests.afirmar((select jsonb_array_length(body) = 2 and body::text like '%dueno@reporte.mx%' and body::text like '%admin@reporte.mx%'
                             and body::text not like '%super@reporte.mx%' and body::text like '%Reporte de noviembre 2026%'
                        from net.enviados order by id desc limit 1), 'una petición; el supervisor no lo recibe');
select tests.afirmar((select count(*) = 2 from public.correos_clientes where tipo = 'reporte' and empresa_id = :'empresa_r'),
  'queda en la bitácora de correos');
select tests.afirmar(public.enviar_reportes_correo('2026-12-02 15:00+00') = 0, 'no se repite el mismo periodo');
update public.empresas set reporte_correo = 'semanal' where id = :'empresa_r';
select tests.afirmar(public.enviar_reportes_correo('2026-12-07 15:00+00') = 2, 'semanal: el lunes, la semana anterior');
select tests.afirmar((select body::text like '%Reporte semanal%' from net.enviados order by id desc limit 1), 'con su título');
update public.empresas set reporte_correo = 'ninguno' where id = :'empresa_r';
select tests.afirmar(public.enviar_reportes_correo('2026-12-14 15:00+00') = 0, 'apagado ya no se manda');

\echo '--- Enviarme uno de prueba'
-- Los reportes programados de arriba cuentan para el límite de 10 minutos.
select tests.afirmar((select (public.enviar_reporte_correo_prueba(:'empresa_r') ->> 'codigo') = 'ESPERA'
                        from (select set_config('request.jwt.claim.sub', :'u_rprop', false)) x),
  'recién mandado el reporte programado, espera 10 minutos');
delete from public.correos_clientes where tipo = 'reporte';
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_rsup', false) \gset
select tests.debe_fallar(format('select public.enviar_reporte_correo_prueba(%L)', :'empresa_r'), 'un supervisor no puede pedirlo');
select set_config('request.jwt.claim.sub', :'u_rprop', false) \gset
select tests.afirmar((public.enviar_reporte_correo_prueba(:'empresa_r') ->> 'correo') = 'dueno@reporte.mx', 'el propietario lo recibe en su correo');
select tests.afirmar((public.enviar_reporte_correo_prueba(:'empresa_r') ->> 'codigo') = 'ESPERA', 'uno cada 10 minutos');
reset role;
select tests.afirmar((select body -> 0 -> 'to' = '["dueno@reporte.mx"]'::jsonb and body::text like '%Reporte semanal%'
                        from net.enviados order by id desc limit 1), 'solo a quien lo pidió; con el reporte apagado usa la semana');
insert into net._http_response select max(id), 200, '{}', null from net.enviados;
select public.revisar_correos_clientes();
select tests.afirmar((select bool_and(estado = 'enviado') from public.correos_clientes where tipo = 'reporte'), 'se anota la entrega');
rollback;

\echo '--- Desde la API'
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_rprop', false) \gset
select tests.afirmar((public.enviar_reporte_correo_prueba(:'empresa_r') ->> 'codigo') = 'SIN_SERVICIO', 'sin el servicio de correo configurado, lo dice');
select tests.debe_fallar('select public.enviar_reportes_correo()', 'nadie de la API dispara el envío programado');
select tests.debe_fallar(format('select public._reporte_datos(%L, current_date, current_date)', :'empresa_r'), 'ni lee los datos del reporte');
select tests.debe_fallar('select * from public.reportes_correo', 'ni ve la tabla de reportes enviados');
update public.empresas set reporte_correo = 'semanal' where id = :'empresa_r';
select tests.afirmar((select reporte_correo = 'semanal' from public.empresas where id = :'empresa_r'), 'el propietario lo configura');
select set_config('request.jwt.claim.sub', :'u_rsup', false) \gset
update public.empresas set reporte_correo = 'mensual' where id = :'empresa_r';
reset role;
select tests.afirmar((select reporte_correo = 'semanal' from public.empresas where id = :'empresa_r'), 'un supervisor no lo cambia');
select tests.debe_fallar(format('update public.empresas set reporte_correo = %L where id = %L', 'diario', :'empresa_r'),
  'solo ninguno, semanal o mensual');
