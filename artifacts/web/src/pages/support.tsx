import { Link } from "wouter";
import { LegalShell } from "@/components/site-chrome";
import { SUPPORT_EMAIL } from "@/lib/site";
import { AI_CONSENT_DISCLOSURE, AI_DATA_DISCLOSURE, INVITE_DISCLOSURE, VAULT_SHARING_DISCLOSURE } from "@/lib/public-copy";

export const SUPPORT_FAQS = [
  {
    q: "How do I reset my password?",
    a: "On the sign-in screen choose \"Forgot password?\" and enter your email. A reset link usually arrives within a few minutes; check your spam folder if it does not.",
  },
  {
    q: "How do I delete my account and data?",
    a: "In the iOS app open Profile, then Delete account. On the web open Profile, then Delete account. Type DELETE and confirm. Your account records are removed, local app data is cleared, and you are signed out. Media cleanup is best effort and can take additional time. If deletion fails or you cannot use either app, email support@333lives.app and we will verify and complete it.",
  },
  {
    q: "Can I use 333 Lives on more than one device?",
    a: "Yes. Your data syncs across the iPhone app and the web app when you are signed in to the same account.",
  },
  {
    q: "How do invitations work?",
    a: `${INVITE_DISCLOSURE} Create one in My Circles.`,
  },
  {
    q: "Are my entries private?",
    a: "Yes. Intentions, journals, memories, letters, recordings, and Vault items are private by default. Only what you post to What's Good, or Vault items you choose to share, can be seen by others.",
  },
  {
    q: "How does Vault sharing work?",
    a: VAULT_SHARING_DISCLOSURE,
  },
  {
    q: "Is my data encrypted?",
    a: "Data travels over encrypted HTTPS connections, and Vault files are encrypted on our servers with AES-256-GCM. This is not end-to-end encryption: our servers manage the keys so they can return your files to you.",
  },
  {
    q: "How do AI features work?",
    a: `${AI_CONSENT_DISCLOSURE} ${AI_DATA_DISCLOSURE}`,
  },
  {
    q: "Does 333 Lives cost anything?",
    a: "There are no subscriptions or in-app purchases today. If pricing changes, we will give notice first.",
  },
  {
    q: "How do I request a copy of my data?",
    a: "Email support@333lives.app with the subject \"Data Request\". We will verify the request and explain what is available; there is no automated export download yet.",
  },
];

export default function Support() {
  return (
    <LegalShell title="Support" eyebrow="We read every message" showDate={false}>
      <div className="rounded-2xl border border-[hsl(var(--gold)/0.3)] p-6 md:p-8">
        <p className="text-[hsl(var(--parchment)/0.75)]">For account issues, bug reports, deletion or data requests, email us. A real person reviews every message.</p>
        <a href={`mailto:${SUPPORT_EMAIL}`} data-testid="link-support-email" className="mt-4 inline-block font-num text-lg">{SUPPORT_EMAIL}</a>
      </div>
      <h2 className="mt-14 text-xl font-bold text-[hsl(var(--parchment))]">Common questions</h2>
      <div className="mt-4 divide-y divide-[hsl(var(--gold)/0.15)]">
        {SUPPORT_FAQS.map((f, i) => (
          <details key={f.q} className="group py-5" data-testid={`faq-${i}`}>
            <summary className="cursor-pointer list-none flex justify-between gap-6 text-[hsl(var(--parchment))] font-medium">
              {f.q}
              <span aria-hidden="true" className="font-num text-[hsl(var(--gold))] transition-transform duration-300 group-open:rotate-45">+</span>
            </summary>
            <p className="mt-3 text-[hsl(var(--parchment)/0.7)] leading-relaxed">{f.a}</p>
          </details>
        ))}
      </div>
      <p className="mt-12 text-sm text-[hsl(var(--parchment)/0.6)]">
        More detail in <Link href="/help">Help</Link>, the <Link href="/privacy-policy">Privacy Policy</Link>, and the <Link href="/terms">Terms</Link>.
      </p>
    </LegalShell>
  );
}
