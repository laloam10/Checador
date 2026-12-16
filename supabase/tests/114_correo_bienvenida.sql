-- =============================================================================
-- Pruebas del correo de bienvenida al propietario (migración 20261215000001).
-- Simula Vault y pg_net dentro de una transacción que se deshace al final, como 110.
-- =============================================================================
\set QUIET on
\pset tuples_only on
\pset format unaligned

\set u_bprop   '00000000-0000-0000-0000-0000000000d1'
\set u_bsocio  '00000000-0000-0000-0000-0000000000d2'
\set u_bsin    '00000000-0000-0000-0000-0000000000d3'

reset role;
insert into auth.users (id, email) values
  (:'u_bprop', 'duena@bienvenida.mx'), (:'u_bsocio', 'socio@bienvenida.mx'), (:'u_bsin', null);

set role authenticated;
select set_config('request.jwt.claim.sub', :'u_bprop', false) \gset
select public.crear_empresa('Tacos <Doña> & Hijos') as empresa_b \gset
select set_config('request.jwt.claim.sub', :'u_bsin', false) \gset
select public.crear_empresa('Empresa Sin Correo') as empresa_sin \gset
reset role;
-- Un administrador no es propietario: no recibe la bienvenida.
insert into public.miembros (empresa_id, user_id, rol) values (:'empresa_b', :'u_bsocio', 'admin');

-- Sin Vault ni pg_net: no se envía nada ni falla.
select tests.afirmar(public.enviar_bienvenidas() = 0, 'sin Vault ni pg_net no se manda la bienvenida');

\echo '--- A quién se le da la bienvenida'
create temp table bv as select * from public.bienvenidas_por_enviar();
select tests.afirmar((select correo = 'duena@bienvenida.mx' and razon_social = 'Tacos <Doña> & Hijos' from bv where empresa_id = :'empresa_b'),
  'la propietaria de una empresa recién creada');
select tests.afirmar((select count(*) = 1 from bv where empresa_id = :'empresa_b'), 'solo a la propietaria, no al administrador');
select tests.afirmar(not exists (select 1 from bv where empresa_id = :'empresa_sin'), 'sin correo del propietario no hay a quién mandarlo');
select tests.afirmar(not exists (select 1 from public.bienvenidas_por_enviar(now() + interval '25 hours') where empresa_id = :'empresa_b'),
  'empresas de más de un día ya no la reciben (las que existían antes de la migración)');
select tests.afirmar(not exists (select 1 from public.bienvenidas_por_enviar(now() - interval '1 hour') where empresa_id = :'empresa_b'),
  'una empresa creada después del momento revisado no cuenta');

\echo '--- Texto del correo'
select public._correo_bienvenida('Tacos <Doña> & Hijos', 'duena@bienvenida.mx',
  'Reloj Checador <no-responder@checador.jemba.mx>', 'https://checador.jemba.mx') as correo \gset
select tests.afirmar(
  (select c->>'from' = 'Reloj Checador <no-responder@checador.jemba.mx>' and c->'to' = '["duena@bienvenida.mx"]'
      and c->>'subject' = 'Te damos la bienvenida a Checador: tus primeros pasos'
   from (select :'correo'::jsonb as c) x),
  'remitente, destinatario y asunto');
select tests.afirmar(
  (select position('https://checador.jemba.mx/manual/guia-rapida-checador.pdf' in c->>'html') > 0
      and position('https://checador.jemba.mx/manual/guia-rapida-checador.pdf' in c->>'text') > 0
      and position('https://checador.jemba.mx/panel' in c->>'html') > 0
   from (select :'correo'::jsonb as c) x),
  'enlaza la guía rápida en PDF y el panel, en HTML y en texto');
select tests.afirmar(
  (select position('Tacos &lt;Doña&gt; &amp; Hijos' in c->>'html') > 0 and position('<Doña>' in c->>'html') = 0
   from (select :'correo'::jsonb as c) x),
  'la razón social se escapa en el HTML');
select tests.afirmar(
  (select position('artículo 132, fracción XXXIV' in c->>'text') > 0 and position('garantiza' in lower(c->>'text')) = 0
      and position('certifica' in lower(c->>'text')) = 0
   from (select :'correo'::jsonb as c) x),
  'cita el fundamento del acuerdo y no promete cumplimiento garantizado ni certificación');
select tests.afirmar(
  (select position('https://checador.jemba.mx/panel/configuracion#avisos' in c->>'html') > 0
      and position('https://checador.jemba.mx/panel/configuracion#avisos' in c->>'text') > 0
      and position('Viene apagado.' in c->>'text') > 0
   from (select :'correo'::jsonb as c) x),
  'menciona el reporte por correo (apagado) con enlace a Configuración → Avisos');

begin;
-- Simulación de Vault y pg_net.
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

\echo '--- Envío'
select tests.afirmar(public.enviar_bienvenidas() >= 1, 'se manda la bienvenida');
select tests.afirmar((select body::text like '%duena@bienvenida.mx%' and body::text like '%https://checador.ejemplo.mx/manual/guia-rapida-checador.pdf%'
                        from net.enviados order by id desc limit 1),
  'va a la propietaria con el enlace a la guía del sitio configurado');
select tests.afirmar((select count(*) = 1 from public.correos_clientes where tipo = 'bienvenida' and empresa_id = :'empresa_b'),
  'queda en la bitácora de correos');
select tests.afirmar(not exists (select 1 from public.bienvenidas_por_enviar() where empresa_id = :'empresa_b'), 'no se repite mientras está en camino');

-- Resend la rechaza: se reintenta, hasta 3 intentos.
insert into net._http_response select max(id), 422, 'dirección inválida', null from net.enviados;
select public.revisar_correos_clientes();
select tests.afirmar((select estado = 'fallido' from public.correos_clientes where tipo = 'bienvenida' and empresa_id = :'empresa_b'),
  'se anota el envío fallido');
select tests.afirmar(exists (select 1 from public.bienvenidas_por_enviar() where empresa_id = :'empresa_b'), 'tras un envío fallido se reintenta');
update public.correos_clientes set estado = 'fallido' where tipo = 'bienvenida' and empresa_id = :'empresa_b';
insert into public.correos_clientes (tipo, empresa_id, correo, estado) values
  ('bienvenida', :'empresa_b', 'duena@bienvenida.mx', 'fallido'), ('bienvenida', :'empresa_b', 'duena@bienvenida.mx', 'fallido');
select tests.afirmar(not exists (select 1 from public.bienvenidas_por_enviar() where empresa_id = :'empresa_b'), 'después de 3 intentos fallidos ya no se reintenta');

-- Entregada: no se vuelve a mandar.
delete from public.correos_clientes where tipo = 'bienvenida' and empresa_id = :'empresa_b';
select tests.afirmar(public.enviar_bienvenidas() >= 1, 'se manda de nuevo para la prueba de entrega');
insert into net._http_response select max(id), 200, '{}', null from net.enviados;
select public.revisar_correos_clientes();
select tests.afirmar((select estado = 'enviado' from public.correos_clientes where tipo = 'bienvenida' and empresa_id = :'empresa_b'),
  'se anota el envío entregado');
select tests.afirmar(not exists (select 1 from public.bienvenidas_por_enviar() where empresa_id = :'empresa_b'), 'una bienvenida entregada no se repite');
rollback;

\echo '--- Desde la API'
set role authenticated;
select set_config('request.jwt.claim.sub', :'u_bprop', false) \gset
select tests.debe_fallar($$select public.enviar_bienvenidas()$$, 'mandar bienvenidas desde la API');
select tests.debe_fallar($$select * from public.bienvenidas_por_enviar()$$, 'leer a quién se le da la bienvenida desde la API');
reset role;
