import { Headset, Mail, Phone } from "lucide-react";

// Set these in the deploy environment. The card hides itself when neither is
// set, so placeholder contact details never reach a page about money.
const SUPPORT_EMAIL = (import.meta.env.VITE_SUPPORT_EMAIL || "").trim();
const SUPPORT_PHONE = (import.meta.env.VITE_SUPPORT_PHONE || "").trim();

export default function AdminContact() {
  if (!SUPPORT_EMAIL && !SUPPORT_PHONE) return null;

  return (
    <section
      className="mt-6 rounded-2xl border border-border bg-card p-5"
      data-testid="admin-contact"
    >
      <div className="flex items-center gap-3">
        <div className="rounded-full bg-primary/10 p-3">
          <Headset className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h3 className="font-semibold">Need help with your payout?</h3>
          <p className="text-sm text-muted-foreground">
            Contact the admin for withdrawal-related questions.
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {SUPPORT_EMAIL && (
          <ContactLink
            href={`mailto:${SUPPORT_EMAIL}`}
            icon={Mail}
            label="Email support"
            value={SUPPORT_EMAIL}
          />
        )}
        {SUPPORT_PHONE && (
          <ContactLink
            href={`tel:${SUPPORT_PHONE.replace(/[^\d+]/g, "")}`}
            icon={Phone}
            label="Call support"
            value={SUPPORT_PHONE}
          />
        )}
      </div>
    </section>
  );
}

function ContactLink({ href, icon: Icon, label, value }) {
  return (
    <a
      href={href}
      className="flex items-center gap-3 rounded-xl border border-border p-3 transition-colors hover:bg-accent"
    >
      <Icon className="h-5 w-5 shrink-0 text-primary" />
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="break-all text-sm font-medium">{value}</p>
      </div>
    </a>
  );
}
