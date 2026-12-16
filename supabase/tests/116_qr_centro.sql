-- =============================================================================
-- Pruebas de la checada con el código QR del centro (migración 20261217000001). Empresa Q.
-- =============================================================================
\set QUIET on
\pset tuples_only on
\pset format unaligned

\set u_qprop   '00000000-0000-0000-0000-000000000118'
\set u_qkiosco '00000000-0000-0000-0000-000000000119'
\set u_qkgral  '00000000-0000-0000-0000-00000000011a'
\set u_qtrab   '00000000-0000-0000-0000-00000000011b'
\set u_qotro   '00000000-0000-0000-0000-00000000011c'

reset role;
insert into auth.users (id) values (:'u_qprop'), (:'u_qkiosco'), (:'u_qkgral'), (:'u_qtrab'), (:'u_qotro');
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_qprop', false) \gset
select public.crear_empresa('Empresa Q SA de CV') as empresa_q \gset
insert into public.centros_trabajo (empresa_id, nombre) values (:'empresa_q', 'Planta') returning id as centro_p \gset
insert into public.centros_trabajo (empresa_id, nombre) values (:'empresa_q', 'Bodega') returning id as centro_b \gset
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, fecha_ingreso)
  values (:'empresa_q', :'centro_p', 'Quique Planta', 'q1', '2026-01-01') returning id as quique \gset
insert into public.trabajadores (empresa_id, centro_trabajo_id, nombre, numero_empleado, fecha_ingreso)
  values (:'empresa_q', :'centro_b', 'Olga Bodega', 'q2', '2026-01-01') returning id as olga \gset
reset role;
update public.trabajadores set user_id = :'u_qtrab' where id = :'quique';
update public.trabajadores set user_id = :'u_qotro' where id = :'olga';
insert into public.miembros (empresa_id, user_id, rol, centro_trabajo_id) values
  (:'empresa_q', :'u_qkiosco', 'kiosco', :'centro_p'), (:'empresa_q', :'u_qkgral', 'kiosco', null);

\echo '--- Código del centro'
select tests.afirmar(
  (select public._qr_codigo('\x00'::bytea, 1) = public._qr_codigo('\x00'::bytea, 1)
          and public._qr_codigo('\x00'::bytea, 1) ~ '^[0-9]{6}$'
          and public._qr_codigo('\x00'::bytea, 1) <> public._qr_codigo('\x01'::bytea, 1)),
  'el código es de 6 dígitos, el mismo para el mismo secreto y ventana, y cambia con el secreto');
select tests.afirmar(public._qr_ventana('2026-12-16 10:00:29+00') = public._qr_ventana('2026-12-16 10:00:00+00')
                     and public._qr_ventana('2026-12-16 10:00:30+00') = public._qr_ventana('2026-12-16 10:00:00+00') + 1,
  'ventanas de 30 segundos');

\echo '--- Lo que muestra el kiosco'
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_qkiosco', false) \gset
select tests.afirmar(public.qr_kiosco() ->> 'codigo' = 'DESACTIVADO', 'sin activarlo en el centro, el kiosco no muestra QR');
select set_config('request.jwt.claim.sub', :'u_qprop', false) \gset
update public.centros_trabajo set qr_kiosco = true where id = :'centro_p';
select set_config('request.jwt.claim.sub', :'u_qkiosco', false) \gset
select public.qr_kiosco() as qr \gset
select tests.afirmar((select (q ->> 'ok')::boolean and q ->> 'centro_id' = :'centro_p' and q ->> 'centro' = 'Planta'
                             and q ->> 'codigo_qr' ~ '^[0-9]{6}$' and (q ->> 'cambia_en')::timestamptz > now()
                        from (select :'qr'::jsonb as q) x),
  'activado: el kiosco del centro muestra su código y cuándo cambia');
select set_config('request.jwt.claim.sub', :'u_qkgral', false) \gset
select tests.afirmar(public.qr_kiosco() ->> 'codigo' = 'SIN_CENTRO', 'un kiosco de toda la empresa con varios centros no muestra QR');
select set_config('request.jwt.claim.sub', :'u_qtrab', false) \gset
select tests.afirmar(public.qr_kiosco() ->> 'codigo' = 'SIN_CENTRO', 'una persona trabajadora no puede obtener el código');
select set_config('request.jwt.claim.sub', :'u_qprop', false) \gset
select tests.afirmar(public.qr_kiosco() ->> 'codigo' = 'SIN_CENTRO', 'el propietario tampoco: solo la cuenta del kiosco');
select tests.debe_fallar('select * from public.centros_qr', 'el secreto del centro no se lee desde la API');

\echo '--- Checadas con el código'
select set_config('request.jwt.claim.sub', :'u_qtrab', false) \gset
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, id_cliente)
  values (:'empresa_q', :'quique', 'entrada', 'pwa', '00000000-0000-4000-8000-000000011601') returning id as q1 \gset
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, id_cliente)
  values (:'empresa_q', :'quique', 'inicio_pausa', 'pwa', '00000000-0000-4000-8000-000000011602') returning id as q2 \gset
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, id_cliente)
  values (:'empresa_q', :'quique', 'fin_pausa', 'pwa', '00000000-0000-4000-8000-000000011603') returning id as q3 \gset
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, id_cliente)
  values (:'empresa_q', :'quique', 'salida', 'pwa', '00000000-0000-4000-8000-000000011604') returning id as q4 \gset
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, id_cliente, diferido, hora_dispositivo)
  values (:'empresa_q', :'quique', 'entrada', 'pwa', '00000000-0000-4000-8000-000000011605', true, now() - interval '1 hour')
  returning id as q5 \gset

select tests.afirmar(public.registrar_qr_checada(:'q1', 'CHECADOR-QR:' || :'centro_p' || ':' || (:'qr'::jsonb ->> 'codigo_qr')) = 'valido',
  'el QR vigente de su centro: válido');
select tests.afirmar(public.registrar_qr_checada(:'q1', '000000') = 'valido'
                     and (select count(*) = 1 from public.qr_evento where evento_id = :'q1'),
  'un solo intento por checada: el segundo no cambia el resultado');
select tests.afirmar(public.registrar_qr_checada(:'q2', :'qr'::jsonb ->> 'codigo_qr') = 'valido',
  'el código de 6 dígitos escrito a mano también vale');
reset role;
-- Un código que no es ninguno de los vigentes.
select c as malo from (values ('123456'), ('654321'), ('111111')) v(c)
 where c not in (select public._qr_codigo(secreto, public._qr_ventana(now()) - k)
                   from public.centros_qr, generate_series(-1, 3) k where centro_trabajo_id = :'centro_p')
 limit 1 \gset
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_qtrab', false) \gset
select tests.afirmar(public.registrar_qr_checada(:'q3', 'CHECADOR-QR:' || :'centro_p' || ':' || :'malo') = 'vencido',
  'un código que no corresponde a la hora de la checada: vencido');
select tests.afirmar(public.registrar_qr_checada(:'q4', 'CHECADOR-QR:' || :'centro_b' || ':' || (:'qr'::jsonb ->> 'codigo_qr')) = 'otro_centro',
  'el QR de otro centro');
select tests.debe_fallar(format($$select public.registrar_qr_checada(%s, 'https://otra-cosa.mx')$$, :'q4'), 'un contenido que no es de Checador');
select tests.debe_fallar(format($$select public.registrar_qr_checada(%s, %L)$$, :'q5', :'qr'::jsonb ->> 'codigo_qr'),
  'una checada sin conexión no admite código (se valida con la hora del servidor)');
select tests.afirmar((select count(*) = 4 from public.qr_evento where trabajador_id = :'quique'),
  'la persona ve el resultado de sus checadas');
select tests.debe_fallar(format($$insert into public.qr_evento (evento_id, empresa_id, trabajador_id, centro_trabajo_id, resultado)
                                  values (%s, %L, %L, %L, 'valido')$$, :'q5', :'empresa_q', :'quique', :'centro_p'),
  'nadie escribe el resultado directamente');

select set_config('request.jwt.claim.sub', :'u_qotro', false) \gset
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, id_cliente)
  values (:'empresa_q', :'olga', 'entrada', 'pwa', '00000000-0000-4000-8000-000000011606') returning id as o1 \gset
select tests.afirmar(public.registrar_qr_checada(:'o1', :'qr'::jsonb ->> 'codigo_qr') is null
                     and not exists (select 1 from public.qr_evento where evento_id = :'o1'),
  'si su centro no tiene el QR activado no se guarda nada');
select tests.afirmar(not exists (select 1 from public.qr_evento where trabajador_id = :'quique'), 'otra persona no ve los resultados ajenos');
select tests.debe_fallar(format($$select public.registrar_qr_checada(%s, '123456')$$, :'q1'), 'registrar el código en la checada de otra persona');

select set_config('request.jwt.claim.sub', :'u_qprop', false) \gset
select tests.afirmar((select array_agg(resultado order by evento_id) = '{valido,valido,vencido,otro_centro}'
                        from public.qr_evento where empresa_id = :'empresa_q'),
  'el propietario ve los resultados de su empresa');
reset role;
