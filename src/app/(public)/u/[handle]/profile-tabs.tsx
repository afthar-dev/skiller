"use client";

import type { ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProfileGigs } from "@/features/gigs";
import { ProfileReels } from "@/features/reels";

/** About (the server-rendered sections), the creator's Reels and Gigs. */
export function ProfileTabs({ handle, children }: { handle: string; children: ReactNode }) {
  return (
    <Tabs defaultValue="about" className="gap-0">
      <TabsList variant="line" className="mx-4 mt-2 sm:mx-0">
        <TabsTrigger value="about">About</TabsTrigger>
        <TabsTrigger value="reels">Reels</TabsTrigger>
        <TabsTrigger value="gigs">Gigs</TabsTrigger>
      </TabsList>
      <TabsContent value="about">{children}</TabsContent>
      <TabsContent value="reels" className="px-4 pt-4 pb-6 sm:px-0">
        <ProfileReels handle={handle} />
      </TabsContent>
      <TabsContent value="gigs" className="px-4 pt-4 pb-6 sm:px-0">
        <ProfileGigs handle={handle} />
      </TabsContent>
    </Tabs>
  );
}
