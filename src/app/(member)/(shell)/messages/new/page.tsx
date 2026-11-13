import { NewConversation } from "@/features/messaging";

const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v) || undefined;

export default async function NewMessagePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return <NewConversation gigId={one(params.gig)} slug={one(params.slug)} to={one(params.to)} />;
}
