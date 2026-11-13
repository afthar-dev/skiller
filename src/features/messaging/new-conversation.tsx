"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth";
import { ProfileAvatar, useProfile } from "@/features/profile";
import { ApiError, api, unwrap } from "@/lib/api";
import { Composer } from "./composer";
import { refreshInbox } from "./queries";

type Props = {
  /** `?gig=`: the gig the first message is about. Needs `slug` to look the seller up. */
  gigId?: string;
  slug?: string;
  /** `?to=`: the handle of the person to write to. */
  to?: string;
};

function useGigTarget(gigId: string | undefined, slug: string | undefined) {
  return useQuery({
    queryKey: ["messaging", "gig", slug],
    enabled: Boolean(gigId && slug),
    queryFn: async () => {
      const gig = unwrap(await api.GET("/v1/gigs/{slug}", { params: { path: { slug: slug! } } }));
      if (gig.id !== gigId) throw new ApiError({ status: 404, code: "NOT_FOUND", message: "That gig does not match." });
      return gig;
    },
  });
}

const notFound = (action?: React.ReactNode) => (
  <Empty title="We could not find who to write to" hint="The gig or profile may be gone. Find them again and use Message." action={action} />
);

/**
 * The compose screen behind "Message seller" (`/messages/new?gig=<id>&slug=<slug>`) and "Message" on a profile (`/messages/new?to=<handle>`).
 * The first message starts the conversation (`POST /v1/conversations`, with the gig's id when it came from a gig) and opens the thread.
 */
export function NewConversation({ gigId, slug, to }: Props) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { me } = useSession();
  const gig = useGigTarget(gigId, slug);
  const handle = gigId ? gig.data?.seller?.handle : to;
  const profile = useProfile(handle, !gigId && Boolean(to));

  const back = (
    <Button asChild variant="outline" className="h-11">
      <Link href="/messages">Back to messages</Link>
    </Button>
  );

  if (!gigId && !to) return <Empty title="Who do you want to message?" hint="Open a gig or a profile and use Message." action={back} />;
  if (gigId && !slug) return notFound(back);

  if (gigId) {
    if (gig.isPending) return <Loading label="Loading the gig" />;
    if (gig.isError) {
      if (gig.error instanceof ApiError && gig.error.status === 404) return notFound(back);
      return <ErrorState error={gig.error} onRetry={() => void gig.refetch()} />;
    }
    if (!gig.data.seller) return notFound(back);
  } else {
    if (profile.isPending) return <Loading label="Loading the profile" />;
    if (profile.isError) {
      if (profile.error instanceof ApiError && profile.error.status === 404) return notFound(back);
      return <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />;
    }
  }

  const person = gigId
    ? { handle: gig.data!.seller!.handle, name: gig.data!.seller!.displayName, avatarUrl: gig.data!.seller!.avatarUrl }
    : { handle: profile.data!.handle, name: profile.data!.displayName, avatarUrl: profile.data!.avatarUrl ?? null };

  if (me && me.profile.handle.toLowerCase() === person.handle.toLowerCase()) {
    return <Empty title="This is you" hint="You cannot message yourself." action={back} />;
  }

  async function start(message: string, clientMessageId: string) {
    const started = unwrap(
      await api.POST("/v1/conversations", { body: { recipientHandle: person.handle, ...(gigId ? { gigId } : {}), message, clientMessageId } }),
    );
    refreshInbox(queryClient);
    router.replace(`/messages/${started.conversation.id}`);
  }

  return (
    <section aria-label="New message" className="flex flex-col gap-4">
      <h1 className="font-display text-2xl font-bold">New message</h1>
      <div className="flex items-center gap-3 rounded-xl border border-border p-3">
        <ProfileAvatar url={person.avatarUrl} name={person.name} handle={person.handle} className="size-12 border-0 text-base" />
        <div className="min-w-0">
          <p className="truncate font-semibold">{person.name}</p>
          <p className="truncate text-sm text-muted-foreground">@{person.handle}</p>
        </div>
      </div>
      {gigId && gig.data && (
        <div className="flex flex-col gap-2 text-sm">
          <p>
            About{" "}
            <Link href={`/gigs/${gig.data.slug}`} className="font-medium underline underline-offset-2">
              {gig.data.title}
            </Link>
          </p>
          <p role="note" className="rounded-md border border-border bg-muted px-3 py-2 text-muted-foreground">
            {gig.data.paymentNotice}
          </p>
        </div>
      )}
      <Composer onSend={start} label={`Message to ${person.name}`} autoFocus action="Send message" />
    </section>
  );
}
