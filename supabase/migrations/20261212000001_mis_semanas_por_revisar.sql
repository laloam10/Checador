-- =============================================================================
-- Checador: semanas por revisar de la propia persona (Mis registros)
--
-- Mis registros muestra, en «Tu conformidad», las semanas terminadas que la persona aún no revisa,
-- con un enlace a cada una (decisión del 2026-12-09). Usa la misma regla que el kiosco, WhatsApp, los
-- avisos y los recordatorios (_semanas_por_confirmar, migración 20261113000001): semanas terminadas de
-- las últimas 8, con checadas, sin respuesta o que objetó y su empresa corrigió después. La respuesta es
-- voluntaria y el silencio no es conformidad (art. 132 fr. XXXIV LFT; interpretación en
-- packages/jornada/README.md).
--
-- Solo la persona dueña de la ficha (trabajadores.user_id = auth.uid()) y sin baja.
-- =============================================================================

create function public.mis_semanas_por_revisar(p_trabajador uuid)
returns table (lunes date, clase text)
language sql stable security definer set search_path = '' as $$
  select s.lunes, s.clase
    from public.trabajadores t
    cross join lateral public._semanas_por_confirmar(t.id) s
   where t.id = p_trabajador
     and t.user_id = (select auth.uid())
     and t.fecha_baja is null
   order by s.lunes
$$;
revoke execute on function public.mis_semanas_por_revisar(uuid) from public, anon;
grant execute on function public.mis_semanas_por_revisar(uuid) to authenticated;
