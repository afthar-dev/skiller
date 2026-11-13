"use client";

import { ADMIN_PERMISSIONS } from "@/components/shell/nav-items";
import { useSession } from "@/features/auth";

export type Permissions = {
  /** True when the signed-in member holds this permission, as `GET /v1/me` last said. The API's answer stays final. */
  can(permission: string): boolean;
  /** True when the member holds at least one of them. */
  canAny(permissions: readonly string[]): boolean;
  /** True when the member holds any admin-area permission (the `/admin` door). */
  isAdmin: boolean;
};

/** What the member may do, read only from the session's `permissions`. Never from role names. */
export function usePermissions(): Permissions {
  const { me } = useSession();
  const held = new Set(me?.permissions ?? []);
  const can = (permission: string) => held.has(permission);
  const canAny = (permissions: readonly string[]) => permissions.some(can);
  return { can, canAny, isAdmin: canAny(ADMIN_PERMISSIONS) };
}
