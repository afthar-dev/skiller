import { Thread } from "@/features/messaging";

export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Thread conversationId={id} />;
}
