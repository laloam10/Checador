-- =============================================================================
-- Pruebas de mis_semanas_por_revisar() (20261212000001): las semanas terminadas sin revisar de la propia
-- persona, con la misma regla que el kiosco y WhatsApp. Continúa sobre 10–112.
-- =============================================================================
\set QUIET on
\pset tuples_only on
\pset format unaligned

\set u_prop '00000000-0000-0000-0000-00000000000a'
\set u_trab '00000000-0000-0000-0000-00000000000d'
\set u_otro '00000000-0000-0000-0000-00000000000f'
select id as empresa_a from public.empresas where razon_social = 'Empresa A SA de CV' \gset
select id as trab_a from public.trabajadores where empresa_id = :'empresa_a' and nombre = 'Ana Pérez' \gset

begin;
-- Una semana terminada hace dos semanas, con checadas y sin respuesta.
select (date_trunc('week', now() at time zone 'America/Mexico_City')::date - 14) as lunes \gset
insert into public.eventos (empresa_id, trabajador_id, tipo, origen, motivo, hora_efectiva) values
  (:'empresa_a', :'trab_a', 'entrada', 'panel', 'Prueba de semanas por revisar', (:'lunes'::date + time '09:00') at time zone 'America/Mexico_City'),
  (:'empresa_a', :'trab_a', 'salida', 'panel', 'Prueba de semanas por revisar', (:'lunes'::date + time '17:00') at time zone 'America/Mexico_City');

set role authenticated;
select set_config('request.jwt.claim.sub', :'u_trab', false) \gset
select tests.afirmar(exists (select 1 from public.mis_semanas_por_revisar(:'trab_a') where lunes = :'lunes' and clase = 'sin_respuesta'),
  'la persona ve su semana terminada sin revisar');
select tests.afirmar(not exists (select 1 from public.mis_semanas_por_revisar(:'trab_a') where lunes >= date_trunc('week', now() at time zone 'America/Mexico_City')::date),
  'la semana en curso no aparece');
insert into public.conformidades (empresa_id, trabajador_id, periodo_inicio, periodo_fin, resumen, respuesta)
  values (:'empresa_a', :'trab_a', :'lunes', :'lunes'::date + 6, '{}', 'conforme');
select tests.afirmar(not exists (select 1 from public.mis_semanas_por_revisar(:'trab_a') where lunes = :'lunes'),
  'con su conformidad la semana deja de aparecer');

-- Solo la dueña de la ficha: ni el empleador ni otra cuenta.
select set_config('request.jwt.claim.sub', :'u_prop', false) \gset
select tests.afirmar(not exists (select 1 from public.mis_semanas_por_revisar(:'trab_a')), 'el empleador no obtiene las semanas de la persona');
select set_config('request.jwt.claim.sub', :'u_otro', false) \gset
select tests.afirmar(not exists (select 1 from public.mis_semanas_por_revisar(:'trab_a')), 'otra cuenta no obtiene nada');
reset role;
set role anon;
select tests.debe_fallar(format($$select * from public.mis_semanas_por_revisar(%L)$$, :'trab_a'), 'sin sesión no se puede consultar');
reset role;
rollback;
