"use client";

import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSession } from "@/features/auth";
import { EditBasicsForm, EditListForm, ProfileImagesForm, useProfile } from "@/features/profile";

const TABS = [
  { value: "basics", label: "Basics" },
  { value: "experience", label: "Experience" },
  { value: "education", label: "Education" },
  { value: "skills", label: "Skills" },
  { value: "portfolio", label: "Portfolio" },
] as const;

export default function EditProfilePage() {
  const { me } = useSession();
  const profile = useProfile(me?.profile.handle);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-2xl font-bold">Edit profile</h1>
      {!me || profile.isPending ? (
        <Loading label="Loading your profile" />
      ) : profile.isError ? (
        <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
      ) : !profile.data ? (
        <Empty title="No profile found" />
      ) : (
        <Tabs defaultValue="basics">
          <TabsList className="h-auto w-full flex-wrap justify-start gap-1">
            {TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value} className="min-h-11 flex-none px-3">
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="basics" className="pt-4">
            <div className="flex flex-col gap-8">
              <ProfileImagesForm />
              <EditBasicsForm profile={profile.data} />
            </div>
          </TabsContent>
          {TABS.slice(1).map((t) => (
            <TabsContent key={t.value} value={t.value} className="pt-4">
              <EditListForm section={t.value as "experience" | "education" | "skills" | "portfolio"} profile={profile.data!} />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </div>
  );
}
