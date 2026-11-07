"use client";

import { RelationList } from "./relation-list";

/** Members the signed-in member has blocked. */
export function BlockedList() {
  return <RelationList kind="blocks" />;
}
