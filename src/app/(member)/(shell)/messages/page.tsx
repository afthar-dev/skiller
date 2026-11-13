export default function MessagesPage() {
  // The list is in the layout. On a phone it is the whole screen; from 1024 px this is the empty pane beside it.
  return (
    <div className="hidden rounded-xl border border-dashed border-border p-10 text-center text-muted-foreground lg:block">
      <p className="font-medium text-foreground">Pick a conversation</p>
      <p className="mt-1 text-sm">Or start one from a gig or a profile.</p>
    </div>
  );
}
