import { useMemo, useState } from "react";
import { Link } from "wouter";
import { Search } from "lucide-react";
import { LegalShell } from "@/components/site-chrome";
import { AI_CONSENT_DISCLOSURE, AI_DATA_DISCLOSURE, INVITE_DISCLOSURE, VAULT_SHARING_DISCLOSURE } from "@/lib/public-copy";

type Topic = { id: string; category: string; title: string; body: string[] };

export const HELP_TOPICS: Topic[] = [
  { id: "what-is", category: "Getting started", title: "What is 333 Lives?", body: [
    "333 Lives is a personal space for three intentions every day, private memories, and the chosen circle you decide to connect with.",
    "It is available as an iPhone app and as a web app. Sign in with the same account on both and your data syncs.",
  ] },
  { id: "daily", category: "Daily practice", title: "Setting your three intentions", body: [
    "Each day, add three intentions on Home. Check each one off as you keep it. Your streak counts consecutive days you show up.",
    "Habits, goals, tasks, gratitude, and workouts sit alongside your intentions and are private to you.",
  ] },
  { id: "memories", category: "Memories and legacy", title: "Memories, journal, and timeline", body: [
    "Save memories, life events, gratitude, and journal entries. They are private by default.",
  ] },
  { id: "letters", category: "Memories and legacy", title: "Legacy letters", body: [
    "Write letters to people you love. Letters stay private in your account. 333 Lives does not deliver letters automatically; you decide if and how to share them.",
  ] },
  { id: "voice", category: "Memories and legacy", title: "Voice memos and Tell Your Story", body: [
    "Record voice memos, and answer guided story questions in writing or by voice. Recordings are stored in your account and are private to you.",
  ] },
  { id: "vault", category: "Vault", title: "The Vault", body: [
    "The Vault holds important documents and details. Vault files are encrypted on our servers with AES-256-GCM before storage. This is not end-to-end encryption: our servers manage the keys so they can return your files to you.",
  ] },
  { id: "vault-sharing", category: "Vault", title: "Sharing Vault items with family", body: [
    VAULT_SHARING_DISCLOSURE,
    "Each of you controls your own direction and can turn it off.",
  ] },
  { id: "circles", category: "Your circle", title: "My Circles and invite links", body: [
    INVITE_DISCLOSURE,
    "Create invite links in My Circles. Joining a circle never grants access to anyone's Vault.",
    "What's Good posts are visible to members of the circle you post to. You can delete your own posts at any time.",
  ] },
  { id: "ai", category: "AI features", title: "AI coach, affirmations, and insights", body: [
    AI_CONSENT_DISCLOSURE,
    AI_DATA_DISCLOSURE,
    "AI responses can be wrong and are not medical, legal, financial, or mental-health advice.",
  ] },
  { id: "privacy", category: "Privacy and account", title: "Privacy and security", body: [
    "Your content is private by default and we never sell your personal information. Data is sent over HTTPS, and Vault files are encrypted on our servers.",
  ] },
  { id: "pricing", category: "Privacy and account", title: "Pricing", body: [
    "There are no subscriptions or in-app purchases today. If pricing changes, we will give notice before any charge applies.",
  ] },
  { id: "age", category: "Privacy and account", title: "Who can use 333 Lives", body: [
    "You must be at least 13, or 16 in the European Economic Area.",
  ] },
  { id: "delete", category: "Privacy and account", title: "Deleting your account", body: [
    "In the iOS app: Profile, then Delete account. On the web: Profile, then Delete account. Type DELETE and confirm. Your account records are removed, local app data is cleared, and you are signed out. Media cleanup is best effort and can take additional time.",
    "If deletion fails or you cannot use either app, email support@333lives.app and we will verify and complete it.",
  ] },
];

export default function Help() {
  const [q, setQ] = useState("");
  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return HELP_TOPICS;
    return HELP_TOPICS.filter((t) => (t.title + " " + t.category + " " + t.body.join(" ")).toLowerCase().includes(term));
  }, [q]);
  const categories = Array.from(new Set(results.map((t) => t.category)));

  return (
    <LegalShell title="Help" eyebrow="How 333 Lives works" showDate={false}>
      <label className="relative block">
        <span className="sr-only">Search help</span>
        <Search aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[hsl(var(--gold)/0.7)]" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search help"
          data-testid="input-help-search"
          className="w-full rounded-xl border border-[hsl(var(--gold)/0.3)] bg-transparent pl-11 pr-4 py-3 text-[hsl(var(--parchment))] placeholder:text-[hsl(var(--parchment)/0.4)] focus:outline-none focus:border-[hsl(var(--gold))]"
        />
      </label>
      {results.length === 0 ? (
        <p className="mt-12 text-[hsl(var(--parchment)/0.65)]" data-testid="text-help-empty">
          Nothing matches "{q}". Try another word, or ask us on the <Link href="/support">Support</Link> page.
        </p>
      ) : (
        categories.map((c) => (
          <section key={c} className="mt-12">
            <h2 className="font-num text-xs uppercase tracking-[0.3em] text-[hsl(var(--gold)/0.85)]">{c}</h2>
            {results.filter((t) => t.category === c).map((t) => (
              <article key={t.id} id={t.id} className="mt-6" data-testid={`help-topic-${t.id}`}>
                <h3 className="!text-lg font-semibold !text-[hsl(var(--parchment))]">{t.title}</h3>
                {t.body.map((p, i) => (
                  <p key={i} className="mt-2 text-[hsl(var(--parchment)/0.72)] leading-relaxed">{p}</p>
                ))}
              </article>
            ))}
          </section>
        ))
      )}
    </LegalShell>
  );
}
