-- =============================================================================
-- Pruebas de vacaciones y ausencias (migración 20261219000001).
-- =============================================================================
\set QUIET on
\pset tuples_only on
\pset format unaligned

\set u_vprop   '00000000-0000-0000-0000-000000000121'
\set u_vsup    '00000000-0000-0000-0000-000000000122'
\set u_vale    '00000000-0000-0000-0000-000000000123'
\set u_vkiosco '00000000-0000-0000-0000-000000000124'
\set u_votro   '00000000-0000-0000-0000-000000000125'
\set lav '{"1":{"entrada":"09:00","salida":"17:00"},"2":{"entrada":"09:00","salida":"17:00"},"3":{"entrada":"09:00","salida":"17:00"},"4":{"entrada":"09:00","salida":"17:00"},"5":{"entrada":"09:00","salida":"17:00"}}'

reset role;
insert into auth.users (id, email) values
  (:'u_vprop', 'dueno@vacaciones.mx'), (:'u_vsup', 'super@vacaciones.mx'), (:'u_vale', 'vale@vacaciones.mx'),
  (:'u_vkiosco', 'kiosco@vacaciones.mx'), (:'u_votro', 'otro@otra.mx');
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_vprop', false) \gset
select public.crear_empresa('Imprenta Vacaciones') as empresa_v \gset
insert into public.centros_trabajo (empresa_id, nombre, zona_horaria) values (:'empresa_v', 'Matriz', 'America/Mexico_City')
  returning id as centro_v \gset
insert into public.horarios (empresa_id, nombre, dias) values (:'empresa_v', 'Oficina', :'lav') returning id as h_v \gset
update public.empresas set horario_predeterminado = :'h_v', aviso_sin_entrada = true where id = :'empresa_v';
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, email, fecha_ingreso)
  values (:'empresa_v', :'centro_v', 'Vale Viajera', 'v1', 'vale@vacaciones.mx', '2023-05-02') returning id as vale \gset
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, fecha_ingreso)
  values (:'empresa_v', :'centro_v', 'Kiko Kiosco', 'v2', '2024-01-08') returning id as kiko \gset
select public.asignar_pin(:'kiko', '5731');
reset role;
update public.trabajadores set user_id = :'u_vale' where id = :'vale';
insert into public.miembros (empresa_id, user_id, rol) values (:'empresa_v', :'u_vsup', 'supervisor');
insert into public.miembros (empresa_id, user_id, rol, centro_trabajo_id) values (:'empresa_v', :'u_vkiosco', 'kiosco', :'centro_v');

\echo '--- Registro desde el panel'
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_vprop', false) \gset
insert into public.ausencias (empresa_id, trabajador_id, tipo, desde, hasta, dias_laborables, nota)
  values (:'empresa_v', :'vale', 'vacaciones', '2026-11-09', '2026-11-13', 5, 'Viaje') returning id as vac_nov \gset
select tests.afirmar((select creado_por = :'u_vprop'::uuid from public.ausencias where id = :'vac_nov'), 'queda quién la registró');
select tests.debe_fallar(format($$insert into public.ausencias (empresa_id, trabajador_id, tipo, desde, hasta, dias_laborables)
  values (%L, %L, 'permiso_con_goce', '2026-11-12', '2026-11-16', 3)$$, :'empresa_v', :'vale'), 'no se encima con otra ausencia');
select tests.debe_fallar(format($$insert into public.ausencias (empresa_id, trabajador_id, tipo, desde, hasta, dias_laborables)
  values (%L, %L, 'incapacidad', '2023-04-01', '2023-04-03', 3)$$, :'empresa_v', :'vale'), 'no antes del ingreso');
select tests.debe_fallar(format($$insert into public.ausencias (empresa_id, trabajador_id, tipo, desde, hasta, dias_laborables)
  values (%L, %L, 'falta', '2026-11-20', '2026-11-20', 1)$$, :'empresa_v', :'vale'), 'no existe el tipo «falta»');
select tests.debe_fallar(format($$insert into public.ausencias (empresa_id, trabajador_id, tipo, desde, hasta, dias_laborables)
  values (%L, %L, 'licencia', '2026-11-20', '2026-11-19', 1)$$, :'empresa_v', :'vale'), 'rango invertido');
select tests.debe_fallar(format($$update public.ausencias set hasta = '2026-11-20' where id = %L$$, :'vac_nov'), 'no se modifica');
select tests.debe_fallar(format($$delete from public.ausencias where id = %L$$, :'vac_nov'), 'no se borra');
-- Una incapacidad mal capturada se anula y se registra de nuevo.
insert into public.ausencias (empresa_id, trabajador_id, tipo, desde, hasta, dias_laborables)
  values (:'empresa_v', :'kiko', 'incapacidad', '2026-12-14', '2026-12-16', 3) returning id as inc_mal \gset
insert into public.ausencias_anuladas (empresa_id, ausencia_id, motivo) values (:'empresa_v', :'inc_mal', 'Era otra persona');
reset role;
select tests.afirmar(public._ausencia_en(:'kiko', '2026-12-15') is null, 'la anulada ya no cuenta');
set role authenticated;
select tests.debe_fallar(format($$insert into public.ausencias_anuladas (empresa_id, ausencia_id, motivo) values (%L, %L, 'otra vez')$$,
  :'empresa_v', :'inc_mal'), 'no se anula dos veces');
insert into public.ausencias (empresa_id, trabajador_id, tipo, desde, hasta, dias_laborables)
  values (:'empresa_v', :'vale', 'vacaciones', '2026-12-14', '2026-12-18', 5) returning id as vac_dic \gset
-- Días ya disfrutados antes de Checador, y su corrección.
insert into public.vacaciones_previas (empresa_id, trabajador_id, anio_servicio, dias) values (:'empresa_v', :'vale', 1, 12), (:'empresa_v', :'vale', 2, 10);
insert into public.vacaciones_previas (empresa_id, trabajador_id, anio_servicio, dias, nota) values (:'empresa_v', :'vale', 2, -2, 'Eran 8');
select tests.afirmar((select sum(dias) = 20 from public.vacaciones_previas where trabajador_id = :'vale'), 'días previos con su corrección');
select tests.debe_fallar(format($$insert into public.vacaciones_previas (empresa_id, trabajador_id, anio_servicio, dias) values (%L, %L, 1, 0)$$,
  :'empresa_v', :'vale'), 'cero días no es una corrección');

select set_config('request.jwt.claim.sub', :'u_vsup', false) \gset
select tests.afirmar((select count(*) = 3 from public.ausencias where empresa_id = :'empresa_v'), 'el supervisor las ve');
select tests.debe_fallar(format($$insert into public.ausencias (empresa_id, trabajador_id, tipo, desde, hasta, dias_laborables)
  values (%L, %L, 'licencia', '2026-10-05', '2026-10-09', 5)$$, :'empresa_v', :'kiko'), 'el supervisor no registra');
select set_config('request.jwt.claim.sub', :'u_votro', false) \gset
select tests.afirmar((select count(*) = 0 from public.ausencias where empresa_id = :'empresa_v'), 'otra empresa no las ve');
select tests.afirmar(not exists (select 1 from public.vacaciones_por_confirmar(:'vale')), 'ni sus vacaciones por confirmar');

\echo '--- Efecto en el aviso de «no ha checado» y en el reporte'
reset role;
select tests.afirmar(not exists (select 1 from public.sin_entrada_por_avisar('2026-12-15 15:20+00') where trabajador_id = :'vale'),
  'de vacaciones no se avisa');
select tests.afirmar(exists (select 1 from public.sin_entrada_por_avisar('2026-12-15 15:20+00') where trabajador_id = :'kiko'),
  'con la incapacidad anulada sí se avisa');
select public._reporte_datos(:'empresa_v', '2026-11-01', '2026-11-30') as datos \gset
select tests.afirmar(:'datos'::jsonb -> 'ausencias' = '{"vacaciones": 5}'::jsonb, 'ausencias del periodo en el reporte');
select tests.afirmar(:'datos'::jsonb -> 'sin_checadas_nombres' = '["Kiko Kiosco"]'::jsonb, 'quien estuvo de vacaciones no cuenta como sin checadas');
select tests.afirmar((:'datos'::jsonb ->> 'vacaciones_por_confirmar')::int = 1, 'vacaciones terminadas sin confirmar');
select tests.afirmar(public._correo_reporte('Imprenta', 'a@b.mx', 'mensual', '2026-11-01', '2026-11-30', :'datos'::jsonb, 'x', 'https://c.mx') ->> 'text'
  like '%Ausencias registradas (días naturales): 5 de vacaciones%1 periodo de vacaciones terminado que la persona no ha confirmado%784 fr. X%',
  'el correo las menciona');

\echo '--- Confirmación desde la app'
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_vale', false) \gset
select tests.afirmar((select array_agg(ausencia_id) = array[:'vac_nov'::uuid] from public.vacaciones_por_confirmar(:'vale')),
  'solo las terminadas (las de diciembre aún no)');
select tests.afirmar((select texto = 'Confirmo que disfruté mis vacaciones del 9 de noviembre de 2026 al 13 de noviembre de 2026: 5 días laborables.'
                        from public.vacaciones_por_confirmar(:'vale')), 'texto que confirma');
select tests.debe_fallar(format($$insert into public.confirmaciones_vacaciones (empresa_id, trabajador_id, ausencia_id, texto, texto_hash, respuesta, user_id, respondido_en)
  values (%L, %L, %L, '', '\x', 'confirma', %L, now())$$, :'empresa_v', :'vale', :'vac_dic', :'u_vale'), 'no confirma unas que no han terminado');
select tests.debe_fallar(format($$insert into public.confirmaciones_vacaciones (empresa_id, trabajador_id, ausencia_id, texto, texto_hash, respuesta, user_id, respondido_en)
  values (%L, %L, %L, '', '\x', 'objeta', %L, now())$$, :'empresa_v', :'vale', :'vac_nov', :'u_vale'), 'objetar requiere comentario');
insert into public.confirmaciones_vacaciones (empresa_id, trabajador_id, ausencia_id, texto, texto_hash, respuesta, user_id, respondido_en)
  values (:'empresa_v', :'vale', :'vac_nov', 'Texto inventado', '\x', 'confirma', :'u_votro', '2020-01-01');
select tests.afirmar((select texto like 'Confirmo que disfruté mis vacaciones del 9 de noviembre%' and user_id = :'u_vale'::uuid
                             and respondido_en > now() - interval '1 minute' and texto_hash = public.sha256_texto(texto)
                        from public.confirmaciones_vacaciones where ausencia_id = :'vac_nov'),
  'el texto, quién y cuándo los pone la base, no el dispositivo');
select tests.afirmar(not exists (select 1 from public.vacaciones_por_confirmar(:'vale')), 'ya no está pendiente');
select tests.debe_fallar(format($$insert into public.confirmaciones_vacaciones (empresa_id, trabajador_id, ausencia_id, texto, texto_hash, respuesta, user_id, respondido_en)
  values (%L, %L, %L, '', '\x', 'confirma', %L, now())$$, :'empresa_v', :'vale', :'vac_nov', :'u_vale'), 'no se responde dos veces');
select tests.debe_fallar(format($$insert into public.ausencias (empresa_id, trabajador_id, tipo, desde, hasta, dias_laborables)
  values (%L, %L, 'vacaciones', '2026-10-05', '2026-10-09', 5)$$, :'empresa_v', :'vale'), 'la persona no registra ausencias');
select tests.afirmar((select count(*) = 2 from public.ausencias), 've solo las suyas (sin la de Kiko)');

\echo '--- Confirmación desde el kiosco'
select set_config('request.jwt.claim.sub', :'u_vprop', false) \gset
insert into public.ausencias (empresa_id, trabajador_id, tipo, desde, hasta, dias_laborables)
  values (:'empresa_v', :'kiko', 'vacaciones', '2026-11-23', '2026-11-27', 5) returning id as vac_kiko \gset
select set_config('request.jwt.claim.sub', :'u_vkiosco', false) \gset
select tests.afirmar((public.kiosco_identificar('v2', '5731') -> 'vacaciones_por_confirmar' -> 0 ->> 'id') = :'vac_kiko',
  'el kiosco muestra las vacaciones por confirmar');
select tests.afirmar(not exists (select 1 from public.vacaciones_por_confirmar(:'kiko')), 'el kiosco no consulta las de otras personas por la API');
select tests.afirmar((public.kiosco_confirmar_vacaciones('v2', '5731', :'vac_kiko', 'objeta', '  ') ->> 'codigo') = 'COMENTARIO',
  'objetar pide comentario');
select tests.afirmar((public.kiosco_confirmar_vacaciones('v2', '0000', :'vac_kiko', 'confirma', null) ->> 'ok')::boolean is false, 'PIN incorrecto');
select tests.afirmar((public.kiosco_confirmar_vacaciones('v2', '5731', :'vac_nov', 'confirma', null) ->> 'codigo') = 'VACACIONES',
  'no confirma las de otra persona');
select tests.afirmar((public.kiosco_confirmar_vacaciones('v2', '5731', :'vac_kiko', 'objeta', 'Regresé el miércoles') ->> 'ok')::boolean,
  'objeta desde el kiosco');
reset role;
select tests.afirmar((select respuesta = 'objeta' and comentario = 'Regresé el miércoles' and user_id = :'u_vkiosco'::uuid
                             and evidencia ->> 'modalidad' = 'pin_kiosco'
                        from public.confirmaciones_vacaciones where ausencia_id = :'vac_kiko'), 'queda con su evidencia');

\echo '--- Cobro en solo lectura'
begin;
update public.ajustes_cobro set activo = true;
update public.suscripciones set estado = 'pago_vencido', pago_vencido_desde = now() - interval '20 days' where empresa_id = :'empresa_v';
select tests.afirmar(public._cobro_situacion(:'empresa_v') ->> 'nivel' = 'solo_lectura', 'empresa en solo lectura');
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_vprop', false) \gset
select tests.debe_fallar(format($$insert into public.ausencias (empresa_id, trabajador_id, tipo, desde, hasta, dias_laborables)
  values (%L, %L, 'licencia', '2026-10-05', '2026-10-09', 5)$$, :'empresa_v', :'kiko'), 'no registra ausencias');
select tests.debe_fallar(format($$insert into public.ausencias_anuladas (empresa_id, ausencia_id, motivo) values (%L, %L, 'x')$$,
  :'empresa_v', :'vac_dic'), 'ni las anula');
select tests.afirmar((select count(*) = 4 from public.ausencias where empresa_id = :'empresa_v'), 'pero las consulta');
reset role;
rollback;
