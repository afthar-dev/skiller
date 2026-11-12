"use client";

import type { ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProfileReels } from "@/features/reels";

/** About (the server-rendered sections) and the creator's Reels. */
export function ProfileTabs({ handle, children }: { handle: string; children: ReactNode }) {
  return (
    <Tabs defaultValue="about" className="gap-0">
      <TabsList variant="line" className="mx-4 mt-2 sm:mx-0">
        <TabsTrigger value="about">About</TabsTrigger>
        <TabsTrigger value="reels">Reels</TabsTrigger>
      </TabsList>
      <TabsContent value="about">{children}</TabsContent>
      <TabsContent value="reels" className="px-4 pt-4 pb-6 sm:px-0">
        <ProfileReels handle={handle} />
      </TabsContent>
    </Tabs>
  );
}
