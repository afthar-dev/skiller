"use client";

import type { ReactNode } from "react";
import { NoAccess } from "@/components/page-states";
import { usePermissions } from "./use-permissions";

type Props = {
  /** Needs this permission... */
  permission?: string;
  /** ...or any one of these. */
  anyOf?: readonly string[];
  /** Shown when the member lacks it. Default: nothing (for a button or menu entry). */
  fallback?: ReactNode;
  /** Shorthand for a whole page: show the "You don't have access" state instead of nothing. */
  page?: boolean;
  children: ReactNode;
};

/** Shows its children only to a member holding the permission. Hiding is a courtesy; the API's 403 is final. */
export function PermissionGate({ permission, anyOf, fallback, page, children }: Props) {
  const { can, canAny } = usePermissions();
  const allowed = permission ? can(permission) : anyOf ? canAny(anyOf) : true;
  if (allowed) return <>{children}</>;
  return <>{page ? <NoAccess /> : (fallback ?? null)}</>;
}
