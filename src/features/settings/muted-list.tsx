"use client";

import { RelationList } from "./relation-list";

/** Creators the signed-in member has muted. */
export function MutedList() {
  return <RelationList kind="mutes" />;
}
