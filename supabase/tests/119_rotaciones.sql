-- =============================================================================
-- Pruebas de la rotación semanal de horarios (migración 20261221000001).
-- =============================================================================
\set QUIET on
\pset tuples_only on
\pset format unaligned

\set u_rprop '00000000-0000-0000-0000-000000000126'
\set u_rsup  '00000000-0000-0000-0000-000000000127'
\set u_rita  '00000000-0000-0000-0000-000000000128'
\set u_rotro '00000000-0000-0000-0000-000000000129'
\set mat '{"1":{"entrada":"07:00","salida":"15:00"},"2":{"entrada":"07:00","salida":"15:00"},"3":{"entrada":"07:00","salida":"15:00"},"4":{"entrada":"07:00","salida":"15:00"},"5":{"entrada":"07:00","salida":"15:00"}}'
\set ves '{"1":{"entrada":"15:00","salida":"23:00"},"2":{"entrada":"15:00","salida":"23:00"},"3":{"entrada":"15:00","salida":"23:00"},"4":{"entrada":"15:00","salida":"23:00"},"5":{"entrada":"15:00","salida":"23:00"}}'
\set noc '{"1":{"entrada":"23:00","salida":"06:00"},"2":{"entrada":"23:00","salida":"06:00"},"3":{"entrada":"23:00","salida":"06:00"},"4":{"entrada":"23:00","salida":"06:00"},"5":{"entrada":"23:00","salida":"06:00"}}'

reset role;
insert into auth.users (id, email) values
  (:'u_rprop', 'dueno@rotacion.mx'), (:'u_rsup', 'super@rotacion.mx'), (:'u_rita', 'rita@rotacion.mx'), (:'u_rotro', 'otro@otra-rot.mx');
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_rprop', false) \gset
select public.crear_empresa('Planta Rotativa') as empresa_r \gset
insert into public.centros_trabajo (empresa_id, nombre, zona_horaria) values (:'empresa_r', 'Planta', 'America/Mexico_City')
  returning id as centro_r \gset
insert into public.horarios (empresa_id, nombre, dias) values (:'empresa_r', 'Matutino', :'mat') returning id as h_mat \gset
insert into public.horarios (empresa_id, nombre, dias) values (:'empresa_r', 'Vespertino', :'ves') returning id as h_ves \gset
insert into public.horarios (empresa_id, nombre, dias) values (:'empresa_r', 'Nocturno', :'noc') returning id as h_noc \gset
update public.empresas set aviso_sin_entrada = true where id = :'empresa_r';

\echo '--- Alta de la rotación'
insert into public.rotaciones (empresa_id, nombre, horarios, inicio)
  values (:'empresa_r', ' Tres turnos ', array[:'h_mat', :'h_ves', :'h_noc']::uuid[], '2026-12-07') returning id as rot \gset
select tests.afirmar((select nombre = 'Tres turnos' from public.rotaciones where id = :'rot'), 'el nombre se recorta');
select tests.debe_fallar(format($$insert into public.rotaciones (empresa_id, nombre, horarios, inicio) values (%L, 'Uno', array[%L]::uuid[], '2026-12-07')$$,
  :'empresa_r', :'h_mat'), 'necesita al menos dos horarios');
select tests.debe_fallar(format($$insert into public.rotaciones (empresa_id, nombre, horarios, inicio) values (%L, 'Martes', array[%L, %L]::uuid[], '2026-12-08')$$,
  :'empresa_r', :'h_mat', :'h_ves'), 'empieza en lunes');

insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, email, fecha_ingreso, rotacion_id, horario_id)
  values (:'empresa_r', :'centro_r', 'Rita Rotativa', 'r1', 'rita@rotacion.mx', '2026-01-05', :'rot', :'h_mat') returning id as rita \gset
select tests.afirmar((select horario_id is null and jornada_pactada_min is null
                             and jsonb_array_length(rotacion_pactada -> 'jornadas') = 3
                             and rotacion_pactada ->> 'inicio' = '2026-12-07'
                        from public.trabajadores where id = :'rita'),
  'con rotación no hay horario fijo ni una sola jornada: se guarda la de cada semana');

\echo '--- Horario y jornada de cada semana'
reset role;
create temp table rp as select rotacion_pactada as r, jornada_pactada_min as j from public.trabajadores where id = :'rita';
select tests.afirmar((select public._horario_en(false, null, r, null, '2026-12-09') = :'h_mat'::uuid from rp), 'semana 1: matutino');
select tests.afirmar((select public._horario_en(false, null, r, null, '2026-12-20') = :'h_ves'::uuid from rp), 'semana 2: vespertino (hasta el domingo)');
select tests.afirmar((select public._horario_en(false, null, r, null, '2026-12-21') = :'h_noc'::uuid from rp), 'semana 3: nocturno');
select tests.afirmar((select public._horario_en(false, null, r, null, '2026-12-28') = :'h_mat'::uuid from rp), 'semana 4 vuelve al primero');
select tests.afirmar((select public._horario_en(false, null, r, null, '2026-12-01') = :'h_noc'::uuid from rp), 'antes del inicio también rota (hacia atrás)');
select tests.afirmar((select public._jornada_en(j, r, '2026-12-14') ->> '1' = '480' and public._jornada_en(j, r, '2026-12-21') ->> '3' = '420' from rp),
  'la jornada pactada es la del horario de esa semana (art. 58)');
select tests.afirmar(public._jornada_en('{"1":480}', null, '2026-12-21') = '{"1":480}', 'sin rotación, la jornada fija');
select tests.afirmar((select public._semana_de(:'rita', '2026-12-21') -> 'jornada_pactada_min' ->> '1' = '420'),
  'el kiosco y WhatsApp calculan la semana con la jornada de su turno');

\echo '--- Aviso de "no ha checado" con el horario del día'
select tests.afirmar(not exists (select 1 from public.sin_entrada_por_avisar('2026-12-16 15:20+00') where trabajador_id = :'rita'),
  'a las 9:20 no se avisa: esa semana entra a las 15:00');
select tests.afirmar((select programada = '15:00' from public.sin_entrada_por_avisar('2026-12-16 21:20+00') where trabajador_id = :'rita'),
  'a las 15:20 sí, con la hora de su turno de esa semana');

\echo '--- Cambios'
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_rprop', false) \gset
update public.horarios set dias = '{"1":{"entrada":"07:00","salida":"14:00"}}' where id = :'h_mat';
select tests.afirmar((select rotacion_pactada -> 'jornadas' -> 0 ->> '1' = '420' from public.trabajadores where id = :'rita'),
  'cambiar un horario de la rotación recalcula a su personal');
update public.rotaciones set horarios = array[:'h_ves', :'h_mat']::uuid[] where id = :'rot';
select tests.afirmar((select jsonb_array_length(rotacion_pactada -> 'horarios') = 2 and rotacion_pactada -> 'horarios' ->> 0 = :'h_ves'
                        from public.trabajadores where id = :'rita'),
  'cambiar la rotación también');
select tests.debe_fallar(format($$delete from public.horarios where id = %L$$, :'h_ves'), 'no se borra un horario que está en una rotación');
select tests.debe_fallar(format($$delete from public.rotaciones where id = %L$$, :'rot'), 'ni una rotación asignada');
update public.trabajadores set sin_horario_fijo = true where id = :'rita';
select tests.afirmar((select rotacion_id is null and rotacion_pactada is null from public.trabajadores where id = :'rita'),
  '«sin horario fijo» quita la rotación');
update public.trabajadores set sin_horario_fijo = false, rotacion_id = :'rot' where id = :'rita';
select tests.afirmar((select rotacion_pactada is not null from public.trabajadores where id = :'rita'), 'y se puede volver a asignar');
update public.trabajadores set rotacion_pactada = '{"inicio":"2026-12-14","horarios":[],"jornadas":[{"1":60}]}' where id = :'rita';
select tests.afirmar((select rotacion_pactada -> 'jornadas' -> 0 ->> '1' <> '60' and jsonb_array_length(rotacion_pactada -> 'horarios') = 2
                        from public.trabajadores where id = :'rita'), 'la jornada de la rotación no se puede escribir a mano');

\echo '--- Permisos'
reset role;
insert into public.miembros (empresa_id, user_id, rol) values (:'empresa_r', :'u_rsup', 'supervisor');
update public.trabajadores set user_id = :'u_rita' where id = :'rita';
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_rsup', false) \gset
select tests.afirmar((select count(*) = 1 from public.rotaciones where empresa_id = :'empresa_r'), 'el supervisor la consulta');
select tests.debe_fallar(format($$insert into public.rotaciones (empresa_id, nombre, horarios, inicio) values (%L, 'Otra', array[%L, %L]::uuid[], '2026-12-07')$$,
  :'empresa_r', :'h_mat', :'h_ves'), 'pero no la crea');
select set_config('request.jwt.claim.sub', :'u_rita', false) \gset
select tests.afirmar((select count(*) = 1 from public.rotaciones where empresa_id = :'empresa_r'), 'la persona ve su rotación');
select set_config('request.jwt.claim.sub', :'u_rotro', false) \gset
select public.crear_empresa('Otra Planta') as empresa_o \gset
select tests.afirmar(not exists (select 1 from public.rotaciones where empresa_id = :'empresa_r'), 'otra empresa no la ve');
insert into public.horarios (empresa_id, nombre, dias) values (:'empresa_o', 'Propio', :'mat') returning id as h_otro \gset
select tests.debe_fallar(format($$insert into public.rotaciones (empresa_id, nombre, horarios, inicio) values (%L, 'Mezcla', array[%L, %L]::uuid[], '2026-12-07')$$,
  :'empresa_o', :'h_otro', :'h_mat'), 'no mezcla horarios de otra empresa');
reset role;
