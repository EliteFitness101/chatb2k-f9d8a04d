-- Restore capability resolution for the existing, explicitly active global CEO authority.
-- Non-CEO operators remain subject to the existing role_permissions mapping.
CREATE OR REPLACE FUNCTION public.has_permission(_user_id uuid, _permission text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.role_permissions rp ON rp.role = ur.role
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = _user_id
      AND p.name = _permission
  )
  OR (
    public.is_super_admin(_user_id)
    AND EXISTS (
      SELECT 1
      FROM public.chatb2k_workspace_admins wa
      JOIN auth.users u ON lower(wa.email) = lower(u.email)
      WHERE u.id = _user_id
        AND wa.role_code = 'super_admin'
        AND wa.scope_level = 'global'
        AND wa.status = 'active'
    )
  );
$function$;
