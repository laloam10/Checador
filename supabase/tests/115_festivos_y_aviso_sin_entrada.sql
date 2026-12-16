-- =============================================================================
-- Pruebas de los días de descanso obligatorio y del aviso de entradas sin checar
-- (migración 20261216000001). Simula Vault y pg_net dentro de una transacción, como 114.
-- =============================================================================
\set QUIET on
\pset tuples_only on
\pset format unaligned

\set u_sprop  '00000000-0000-0000-0000-000000000115'
\set u_sadmin '00000000-0000-0000-0000-000000000116'
\set u_ssup   '00000000-0000-0000-0000-000000000117'
\set lav '{"1":{"entrada":"09:00","salida":"17:00"},"2":{"entrada":"09:00","salida":"17:00"},"3":{"entrada":"09:00","salida":"17:00"},"4":{"entrada":"09:00","salida":"17:00"},"5":{"entrada":"09:00","salida":"17:00"}}'
-- Martes 15 de diciembre de 2026, hora del centro de México (UTC-6).
\set martes_0920 '2026-12-15 15:20+00'

\echo '--- Calendario del art. 74 (mismas fechas que packages/jornada/test/festivos.test.ts)'
select tests.afirmar(
  (select array_agg(d::date order by d) from generate_series('2026-01-01'::date, '2026-12-31', '1 day') d
    where public.descanso_obligatorio(d::date) is not null)
  = '{2026-01-01,2026-02-02,2026-03-16,2026-05-01,2026-09-16,2026-11-16,2026-12-25}'::date[], 'calendario 2026');
select tests.afirmar(
  (select array_agg(d::date order by d) from generate_series('2027-01-01'::date, '2027-12-31', '1 day') d
    where public.descanso_obligatorio(d::date) is not null)
  = '{2027-01-01,2027-02-01,2027-03-15,2027-05-01,2027-06-06,2027-09-16,2027-11-15,2027-12-25}'::date[],
  'calendario 2027, con la jornada electoral federal');
select tests.afirmar(
  (select array_agg(d::date order by d) from generate_series('2028-01-01'::date, '2028-12-31', '1 day') d
    where public.descanso_obligatorio(d::date) is not null)
  = '{2028-01-01,2028-02-07,2028-03-20,2028-05-01,2028-09-16,2028-11-20,2028-12-25}'::date[], 'calendario 2028');
select tests.afirmar(
  (select array_agg(d::date order by d) from generate_series('2029-01-01'::date, '2029-12-31', '1 day') d
    where public.descanso_obligatorio(d::date) is not null)
  = '{2029-01-01,2029-02-05,2029-03-19,2029-05-01,2029-09-16,2029-11-19,2029-12-25}'::date[], 'calendario 2029');
select tests.afirmar(
  (select array_agg(d::date order by d) from generate_series('2030-01-01'::date, '2030-12-31', '1 day') d
    where public.descanso_obligatorio(d::date) is not null)
  = '{2030-01-01,2030-02-04,2030-03-18,2030-05-01,2030-06-02,2030-09-16,2030-10-01,2030-11-18,2030-12-25}'::date[],
  'calendario 2030, con elección y transmisión del Ejecutivo');
select tests.afirmar(public.descanso_obligatorio('2027-06-06') = 'Jornada electoral federal', 'motivo del festivo');

reset role;
insert into auth.users (id, email) values
  (:'u_sprop', 'dueno@sinentrada.mx'), (:'u_sadmin', 'admin@sinentrada.mx'), (:'u_ssup', 'super@sinentrada.mx');
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_sprop', false) \gset
select public.crear_empresa('Panadería <La Espiga>') as empresa_s \gset
insert into public.centros_trabajo (empresa_id, nombre) values (:'empresa_s', 'Matriz') returning id as centro_s \gset
insert into public.horarios (empresa_id, nombre, dias) values (:'empresa_s', 'Oficina', :'lav') returning id as h_s \gset
update public.empresas set horario_predeterminado = :'h_s' where id = :'empresa_s';
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, fecha_ingreso)
  values (:'empresa_s', :'centro_s', 'Ana Ausente', 's1', '2026-01-01') returning id as ana \gset
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, fecha_ingreso)
  values (:'empresa_s', :'centro_s', 'Beto Puntual', 's2', '2026-01-01') returning id as beto \gset
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, fecha_ingreso, sin_horario_fijo)
  values (:'empresa_s', :'centro_s', 'Carla Libre', 's3', '2026-01-01', true);
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, fecha_ingreso)
  values (:'empresa_s', :'centro_s', 'Dora Anulada', 's4', '2026-01-01') returning id as dora \gset
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, fecha_ingreso)
  values (:'empresa_s', :'centro_s', 'Fer Corregido', 's5', '2026-01-01') returning id as fer \gset
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, fecha_ingreso, dia_descanso)
  values (:'empresa_s', :'centro_s', 'Gil Descansa', 's6', '2026-01-01', 2);
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, fecha_ingreso)
  values (:'empresa_s', :'centro_s', 'Hilda Nueva', 's7', '2026-12-20');
-- Entradas del martes: Beto a tiempo; Dora checó pero se anuló; Fer checó a las 03:00 (fuera de la
-- ventana) y se corrigió a las 09:05.
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, motivo, hora_efectiva)
  values (:'empresa_s', :'beto', 'entrada', 'panel', 'Prueba', '2026-12-15 14:55+00');
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, motivo, hora_efectiva)
  values (:'empresa_s', :'dora', 'entrada', 'panel', 'Prueba', '2026-12-15 15:02+00') returning id as ev_dora \gset
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, motivo, hora_efectiva, corrige_evento_id)
  values (:'empresa_s', :'dora', 'anulacion', 'panel', 'Era de otra persona', '2026-12-15 15:02+00', :ev_dora);
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, motivo, hora_efectiva)
  values (:'empresa_s', :'fer', 'entrada', 'panel', 'Prueba', '2026-12-15 09:00+00') returning id as ev_fer \gset
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, motivo, hora_efectiva, corrige_evento_id)
  values (:'empresa_s', :'fer', 'correccion', 'panel', 'Entró 09:05', '2026-12-15 15:05+00', :ev_fer);
reset role;
insert into public.miembros (empresa_id, user_id, rol) values (:'empresa_s', :'u_sadmin', 'admin'), (:'empresa_s', :'u_ssup', 'supervisor');

\echo '--- Interruptor'
select tests.afirmar((select not aviso_sin_entrada from public.empresas where id = :'empresa_s'), 'apagado por omisión');
select tests.afirmar(not exists (select 1 from public.sin_entrada_por_avisar(:'martes_0920') where empresa_id = :'empresa_s'),
  'apagado, no se avisa a nadie');
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_ssup', false) \gset
update public.empresas set aviso_sin_entrada = true where id = :'empresa_s';
reset role;
select tests.afirmar((select not aviso_sin_entrada from public.empresas where id = :'empresa_s'), 'el supervisor no lo enciende');
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_sprop', false) \gset
update public.empresas set aviso_sin_entrada = true where id = :'empresa_s';
reset role;
select tests.afirmar((select aviso_sin_entrada from public.empresas where id = :'empresa_s'), 'el propietario lo enciende');

\echo '--- A quién se avisa'
create temp table se as select * from public.sin_entrada_por_avisar(:'martes_0920') where empresa_id = :'empresa_s';
select tests.afirmar((select array_agg(nombre order by nombre) = '{"Ana Ausente","Dora Anulada"}' from se),
  'quien no tiene entrada (o se la anularon); no quien checó, ni sin horario fijo, ni en su descanso, ni antes de su ingreso');
select tests.afirmar((select bool_and(programada = '09:00' and centro = 'Matriz' and fecha = '2026-12-15') from se),
  'con su hora de entrada, centro y fecha local');
select tests.afirmar(not exists (select 1 from public.sin_entrada_por_avisar('2026-12-15 15:14+00') where empresa_id = :'empresa_s'),
  'antes de 15 minutos de su hora no se avisa');
update public.horarios set tolerancia_min = 30 where id = :'h_s';
select tests.afirmar(not exists (select 1 from public.sin_entrada_por_avisar(:'martes_0920') where empresa_id = :'empresa_s'),
  'con tolerancia mayor, se espera a que termine');
update public.horarios set tolerancia_min = 10 where id = :'h_s';
select tests.afirmar(not exists (select 1 from public.sin_entrada_por_avisar('2026-12-15 23:00+00') where empresa_id = :'empresa_s'),
  'después de la hora de salida ya no se avisa');
select tests.afirmar(not exists (select 1 from public.sin_entrada_por_avisar('2026-11-16 15:20+00') where empresa_id = :'empresa_s'),
  'en día de descanso obligatorio (16 de noviembre de 2026, art. 74 fr. VI) no se avisa');
select tests.afirmar(not exists (select 1 from public.sin_entrada_por_avisar('2026-12-19 15:20+00') where empresa_id = :'empresa_s'),
  'en un día que el horario no incluye (sábado) no se avisa');

\echo '--- Texto del correo'
select public._correo_sin_entrada('Panadería <La Espiga>', 'dueno@sinentrada.mx',
  '[{"nombre":"Ana <Ausente>","programada":"09:00","centro":"Matriz"}]',
  'Checador <avisos@ejemplo.mx>', 'https://checador.ejemplo.mx') as c1 \gset
select tests.afirmar((select c->>'subject' = 'Sin checar entrada: Ana <Ausente>' and c->'to' = '["dueno@sinentrada.mx"]'
                        from (select :'c1'::jsonb as c) x), 'asunto con el nombre si es una persona');
select tests.afirmar((select position('Ana &lt;Ausente&gt;' in c->>'html') > 0 and position('<Ausente>' in c->>'html') = 0
                             and position('La Espiga' in c->>'html') > 0 and position('&lt;La Espiga&gt;' in c->>'html') > 0
                        from (select :'c1'::jsonb as c) x), 'nombre y razón social escapados en el HTML');
select tests.afirmar((select position('https://checador.ejemplo.mx/panel/configuracion#avisos' in c->>'html') > 0
                             and position('https://checador.ejemplo.mx/panel/configuracion#avisos' in c->>'text') > 0
                             and position('no descuenta nada' in c->>'text') > 0
                        from (select :'c1'::jsonb as c) x), 'explica que es informativo y cómo desactivarlo');
select tests.afirmar((select c->>'subject' = '2 personas sin checar entrada'
                        from (select public._correo_sin_entrada('X', 'a@b.mx',
                                '[{"nombre":"A","programada":"09:00","centro":"M"},{"nombre":"B","programada":"09:00","centro":"M"}]',
                                'r', 'https://x.mx') as c) x), 'asunto con el número si son varias');

-- Sin Vault ni pg_net: no se manda nada ni falla.
select tests.afirmar(public.enviar_avisos_sin_entrada(:'martes_0920') = 0, 'sin Vault ni pg_net no se manda nada');
select tests.afirmar(not exists (select 1 from public.avisos_sin_entrada), 'y no se anota a nadie como avisado');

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
-- Un aviso de hace más de 90 días se borra.
insert into public.avisos_sin_entrada (empresa_id, trabajador_id, fecha, programada, avisado_en)
  values (:'empresa_s', :'ana', '2026-09-01', '09:00', '2026-09-01 15:20+00');

\echo '--- Envío'
select tests.afirmar(public.enviar_avisos_sin_entrada(:'martes_0920') = 2, 'un correo al propietario y otro al administrador');
select tests.afirmar((select jsonb_array_length(body) = 2 and body::text like '%dueno@sinentrada.mx%' and body::text like '%admin@sinentrada.mx%'
                             and body::text not like '%super@sinentrada.mx%' and body::text like '%2 personas sin checar entrada%'
                        from net.enviados order by id desc limit 1),
  'en una sola petición, con las dos personas; el supervisor no lo recibe');
select tests.afirmar((select count(*) = 2 from public.correos_clientes where tipo = 'sin_entrada' and empresa_id = :'empresa_s'),
  'queda en la bitácora de correos');
select tests.afirmar((select count(*) = 2 from public.avisos_sin_entrada where fecha = '2026-12-15'), 'se anota a las dos personas');
select tests.afirmar(not exists (select 1 from public.avisos_sin_entrada where fecha = '2026-09-01'), 'el aviso de hace más de 90 días se borró');
select tests.afirmar(public.enviar_avisos_sin_entrada('2026-12-15 15:45+00') = 0, 'no se repite el mismo día');
select tests.afirmar(exists (select 1 from public.sin_entrada_por_avisar('2026-12-16 15:20+00') where trabajador_id = :'ana'),
  'al día siguiente se vuelve a revisar');
update public.empresas set aviso_sin_entrada = false where id = :'empresa_s';
select tests.afirmar(public.enviar_avisos_sin_entrada('2026-12-16 15:20+00') = 0, 'al apagarlo ya no se manda');
insert into net._http_response select max(id), 200, '{}', null from net.enviados;
select public.revisar_correos_clientes();
select tests.afirmar((select bool_and(estado = 'enviado') from public.correos_clientes where tipo = 'sin_entrada'), 'se anota la entrega');
rollback;

\echo '--- Desde la API'
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_sprop', false) \gset
select tests.debe_fallar($$select public.enviar_avisos_sin_entrada()$$, 'mandar avisos desde la API');
select tests.debe_fallar($$select * from public.sin_entrada_por_avisar()$$, 'leer quién no ha checado desde la API');
select tests.debe_fallar($$select * from public.avisos_sin_entrada$$, 'leer el registro de avisos desde la API');
select tests.debe_fallar($$select public.descanso_obligatorio('2027-01-01')$$, 'el calendario SQL no se expone');
reset role;
update public.empresas set aviso_sin_entrada = false where id = :'empresa_s';
