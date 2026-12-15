import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { AdminPermission, AdminRole } from "@/lib/rbac";

const ADMIN_PERMISSIONS: readonly AdminPermission[] = [
  "orders.read",
  "orders.write",
  "payments.read",
  "payments.manage",
  "inventory.read",
  "inventory.manage",
  "customers.read",
  "customers.manage",
  "analytics.read",
  "audit.read",
  "hub.manage",
  "catalog.manage",
  "content.manage",
];

/**
 * Capability check for the command center. Runs as the calling user so the
 * database (not the client) decides what the operator may see.
 */
export async function hasPermission(
  supabase: SupabaseClient<Database>,
  userId: string,
  permission: AdminPermission,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("has_permission", {
    _user_id: userId,
    _permission: permission,
  });
  if (error) {
    console.error("[rbac] has_permission failed", error);
    return false;
  }
  return data === true;
}

/** All enterprise roles + effective permissions held by a user. */
export async function loadCapabilities(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<{ roles: AdminRole[]; permissions: AdminPermission[]; legacyAdmin: boolean }> {
  const [assignRes, legacyRes] = await Promise.all([
    supabase.from("admin_role_assignments").select("role").eq("user_id", userId),
    supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle(),
  ]);
  const roles = (assignRes.data ?? []).map((r) => r.role as AdminRole);
  const legacyAdmin = Boolean(legacyRes.data);

  // Resolve the effective permission set through the same database authority
  // used by protected operations. This includes active global workspace admins
  // without weakening the role/permission mapping for other operators.
  const checks = await Promise.all(
    ADMIN_PERMISSIONS.map(async (permission) => ({
      permission,
      allowed: await hasPermission(supabase, userId, permission),
    })),
  );
  const permissions = checks.filter((check) => check.allowed).map((check) => check.permission);

  return { roles, permissions, legacyAdmin };
}
