-- =============================================================================
-- Pruebas de la licencia interna (20261210000001). Continúa sobre 10–111 (cobro encendido).
-- =============================================================================
\set QUIET on
\pset tuples_only on
\pset format unaligned

\set u_prop '00000000-0000-0000-0000-00000000000a'
\set u_trab '00000000-0000-0000-0000-00000000000d'
select id as empresa_a from public.empresas where razon_social = 'Empresa A SA de CV' \gset
select id as trab_a from public.trabajadores where empresa_id = :'empresa_a' and nombre = 'Ana Pérez' \gset

begin;
update public.ajustes_cobro set activo = true;
-- Prueba vencida hace 10 días: con el cobro encendido, suspendida.
update public.suscripciones set estado = 'prueba', periodo_fin = null, pago_vencido_desde = null, suscripcion_externa = null,
       prueba_hasta = now() - interval '10 days' where empresa_id = :'empresa_a';
select tests.afirmar(public._cobro_situacion(:'empresa_a') ->> 'nivel' = 'suspendida', 'sin licencia: prueba vencida, suspendida');

-- Candado: solo empresas con un propietario @jemba.mx.
update auth.users set email = 'duena@otra-empresa.mx' where id = :'u_prop';
select tests.debe_fallar(format($$select public.otorgar_licencia_interna(%L, 'Prueba de licencia')$$, :'empresa_a'),
  'licencia interna a una empresa sin propietario @jemba.mx');
update auth.users set email = 'hola@jemba.mx' where id = :'u_prop';
select tests.debe_fallar(format($$select public.otorgar_licencia_interna(%L, 'x')$$, :'empresa_a'), 'licencia sin motivo');
select tests.afirmar((public.otorgar_licencia_interna(:'empresa_a', 'Empresa creadora del sistema') ->> 'licencia') = 'interna',
  'con propietario @jemba.mx se otorga');

-- Con licencia: sin restricciones aunque el cobro esté encendido y la prueba haya vencido.
select tests.afirmar(public._cobro_situacion(:'empresa_a') ->> 'nivel' = 'ninguna', 'con licencia: sin restricciones');
select tests.afirmar(public._cobro_situacion(:'empresa_a') ->> 'licencia' = 'interna', 'la situación dice que tiene licencia interna');
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_trab', false) \gset
insert into public.eventos (empresa_id, trabajador_id, tipo, origen) values (:'empresa_a', :'trab_a', 'entrada', 'pwa');
select tests.afirmar(true, 'con licencia el personal checa');
select set_config('request.jwt.claim.sub', :'u_prop', false) \gset
select tests.afirmar((public.situacion_cobro(:'empresa_a') ->> 'licencia') = 'interna', 'el panel sabe que tiene licencia');
select tests.debe_fallar(format($$select public.otorgar_licencia_interna(%L, 'Desde la API no')$$, :'empresa_a'), 'otorgar licencia desde la API');
select tests.debe_fallar(format($$select public.quitar_licencia_interna(%L)$$, :'empresa_a'), 'quitar licencia desde la API');
select tests.debe_fallar(format($$update public.suscripciones set licencia = 'interna' where empresa_id = %L$$, :'empresa_a'), 'escribir la licencia desde la API');
reset role;
select tests.afirmar(not exists (select 1 from public._destinatarios_aviso_cambio() where empresa_id = :'empresa_a'),
  'con licencia no recibe avisos de cambio de precio');

-- Al quitarla, vuelven las reglas de cobro.
select public.quitar_licencia_interna(:'empresa_a');
select tests.afirmar(public._cobro_situacion(:'empresa_a') ->> 'nivel' = 'suspendida', 'al quitar la licencia vuelven las restricciones');
rollback;
