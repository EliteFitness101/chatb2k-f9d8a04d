-- Allow signed-in operators to invoke the capability resolver.
-- The function remains SECURITY DEFINER and performs the authorization decision internally.
-- Anonymous access is intentionally not granted.
GRANT EXECUTE ON FUNCTION public.has_permission(uuid, text) TO authenticated;
