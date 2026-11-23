import { Link } from "wouter";
import { Lock, Mail, Mic, BookOpen, ShieldCheck, Link2, Sparkles, EyeOff } from "lucide-react";
import { AppStoreBadge, PublicFooter, PublicHeader, useReveal } from "@/components/site-chrome";
import { FOUNDER_IMAGE_URL, asset } from "@/lib/site";

const STEPS = [
  { n: "01", title: "Set three intentions", text: "Each morning, name three things you mean to do today. Three is small enough to keep and big enough to matter." },
  { n: "02", title: "Live them, check them off", text: "Mark each one as you keep it. Your streak counts the days you show up, so progress is something you can see." },
  { n: "03", title: "Keep what matters", text: "Save memories, gratitude, and the things you want remembered, privately, in one place that is yours." },
];

const LEGACY = [
  { icon: Lock, title: "The Vault", text: "Store important documents and details. Vault files are encrypted on our servers. Share an item with family only if you choose to, one person at a time." },
  { icon: Mail, title: "Legacy letters", text: "Write letters to the people you love. They stay private in your account; 333 Lives does not send them for you." },
  { icon: Mic, title: "Voice memos", text: "Record your voice, your stories, and your reflections, and keep them with the rest of your life's record." },
  { icon: BookOpen, title: "Tell your story", text: "Answer guided questions about your life, in writing or by voice, a chapter at a time." },
];

const PRIVACY = [
  { icon: EyeOff, title: "Private by default", text: "Intentions, journals, memories, letters, and recordings are visible only to you unless you use a sharing feature." },
  { icon: ShieldCheck, title: "Never sold", text: "We do not sell, rent, or trade your personal information." },
  { icon: Link2, title: "Your chosen circle", text: "Invite people with a link you send yourself. Vault sharing is opt-in and goes one direction at a time." },
  { icon: Sparkles, title: "AI only with consent", text: "AI features stay off until you turn them on. They use Claude by Anthropic, which never sees your Vault, letters, or recordings." },
];

export default function Landing() {
  const rootRef = useReveal<HTMLDivElement>();
  return (
    <div ref={rootRef} className="public-site min-h-[100dvh] flex flex-col overflow-x-hidden">
      <PublicHeader
        right={
          <p className="text-sm text-[hsl(var(--parchment)/0.6)]">
            <span className="hidden sm:inline">Already a member? </span>
            <Link href="/sign-in" data-testid="link-sign-in" className="text-[hsl(var(--gold))] underline-offset-4 hover:underline">Sign in</Link>
          </p>
        }
      />

      {/* Hero */}
      <section className="relative px-6 md:px-12 pt-10 md:pt-16 pb-24 md:pb-32">
        <div className="max-w-6xl mx-auto grid md:grid-cols-[1.25fr_1fr] gap-12 items-center">
          <div>
            <p className="rise-in font-num text-xs uppercase tracking-[0.35em] text-[hsl(var(--gold)/0.85)]">A personal space</p>
            <h1 className="rise-in mt-6 text-[2.6rem] leading-[0.98] sm:text-6xl lg:text-7xl font-extrabold text-[hsl(var(--parchment))]" style={{ animationDelay: "120ms" }} data-testid="text-headline">
              Three intentions.<br />
              <span className="text-[hsl(var(--gold))]">Every single day.</span>
            </h1>
            <p className="rise-in mt-8 max-w-xl text-lg text-[hsl(var(--parchment)/0.72)] leading-relaxed" style={{ animationDelay: "240ms" }}>
              333 Lives is a personal space for three intentions every day, private memories, and the chosen circle you decide to connect with.
            </p>
            <div className="rise-in mt-10 flex flex-wrap items-center gap-5" style={{ animationDelay: "360ms" }}>
              <AppStoreBadge />
              <p className="text-sm text-[hsl(var(--parchment)/0.55)]">
                Already a member? <Link href="/sign-in" data-testid="link-sign-in-hero" className="text-[hsl(var(--gold))] underline underline-offset-4">Sign in on the web</Link>
              </p>
            </div>
          </div>
          <div className="relative mx-auto w-64 sm:w-80 md:w-full max-w-sm aspect-square">
            <div aria-hidden="true" className="halo-breathe absolute inset-[8%] rounded-full" style={{ background: "radial-gradient(circle, hsl(43 62% 54% / .28), transparent 65%)" }} />
            <img src={asset("/assets/logo-mark.png")} alt="The 333 Lives wings and halo mark" width={420} height={420} className="relative w-full h-full object-contain" />
          </div>
        </div>
      </section>

      <div className="gold-rule" />

      {/* What 333 means */}
      <section className="px-6 md:px-12 py-24 md:py-32" aria-labelledby="meaning">
        <div className="max-w-6xl mx-auto grid md:grid-cols-[auto_1fr] gap-10 md:gap-20 items-start">
          <p aria-hidden="true" className="reveal font-num text-[7rem] md:text-[11rem] leading-none text-[hsl(var(--gold))]">333</p>
          <div className="reveal">
            <h2 id="meaning" className="text-2xl md:text-4xl font-bold">Why three, why every day</h2>
            <p className="mt-6 text-lg text-[hsl(var(--parchment)/0.72)] leading-relaxed max-w-2xl">
              Three intentions is the whole method. Not a list of thirty, not a plan for the year. Three things, chosen today, kept today. Do it again tomorrow. Days become a streak, and a streak becomes a record of the life you are actually living.
            </p>
            <p className="mt-4 text-lg text-[hsl(var(--parchment)/0.72)] leading-relaxed max-w-2xl">
              Around that daily practice sit the things worth keeping: memories, gratitude, letters, your own voice, and the few people you choose to let in.
            </p>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="px-6 md:px-12 pb-24 md:pb-32" aria-labelledby="how">
        <div className="max-w-6xl mx-auto">
          <h2 id="how" className="reveal text-2xl md:text-4xl font-bold">How it works</h2>
          <ol className="mt-12 border-t border-[hsl(var(--gold)/0.2)]">
            {STEPS.map((s, i) => (
              <li key={s.n} className="reveal group grid grid-cols-[4rem_1fr] md:grid-cols-[8rem_1fr_1.3fr] gap-4 md:gap-10 py-8 md:py-10 border-b border-[hsl(var(--gold)/0.2)]" style={{ transitionDelay: `${i * 90}ms` }} data-testid={`step-${s.n}`}>
                <span className="font-num text-2xl md:text-4xl text-[hsl(var(--gold))] transition-transform duration-500 group-hover:translate-x-1">{s.n}</span>
                <h3 className="text-xl md:text-2xl font-semibold">{s.title}</h3>
                <p className="col-start-2 md:col-start-auto text-[hsl(var(--parchment)/0.68)] leading-relaxed">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Legacy */}
      <section className="px-6 md:px-12 py-24 md:py-32 bg-[hsl(var(--ink-2))]" aria-labelledby="legacy">
        <div className="max-w-6xl mx-auto">
          <div className="reveal max-w-2xl">
            <p className="font-num text-xs uppercase tracking-[0.3em] text-[hsl(var(--gold)/0.85)]">Legacy</p>
            <h2 id="legacy" className="mt-4 text-2xl md:text-4xl font-bold">For the things you want remembered</h2>
            <p className="mt-5 text-[hsl(var(--parchment)/0.68)] leading-relaxed">Tools for keeping your story, written down by you, held privately until you decide otherwise.</p>
          </div>
          <div className="mt-14 grid sm:grid-cols-2 gap-px bg-[hsl(var(--gold)/0.18)] rounded-2xl overflow-hidden">
            {LEGACY.map((f) => (
              <div key={f.title} className="reveal bg-[hsl(var(--ink-2))] p-8 md:p-10 transition-colors duration-500 hover:bg-[hsl(var(--ink))]">
                <f.icon aria-hidden="true" className="h-6 w-6 text-[hsl(var(--gold))]" />
                <h3 className="mt-6 text-lg md:text-xl font-semibold">{f.title}</h3>
                <p className="mt-3 text-[hsl(var(--parchment)/0.68)] leading-relaxed">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Privacy */}
      <section className="px-6 md:px-12 py-24 md:py-32" aria-labelledby="privacy">
        <div className="max-w-6xl mx-auto grid md:grid-cols-[1fr_1.4fr] gap-12">
          <div className="reveal">
            <h2 id="privacy" className="text-2xl md:text-4xl font-bold">Yours, and only yours</h2>
            <p className="mt-5 text-[hsl(var(--parchment)/0.68)] leading-relaxed">
              Your data is encrypted in transit, and Vault files are encrypted on our servers. That is not end-to-end encryption, and we say so plainly.
            </p>
            <Link href="/privacy-policy" data-testid="link-privacy-landing" className="inline-block mt-6 text-[hsl(var(--gold))] underline underline-offset-4">Read the privacy policy</Link>
          </div>
          <dl className="grid sm:grid-cols-2 gap-x-10 gap-y-10">
            {PRIVACY.map((p) => (
              <div key={p.title} className="reveal">
                <dt className="flex items-center gap-3 font-expanded font-semibold">
                  <p.icon aria-hidden="true" className="h-5 w-5 text-[hsl(var(--gold))]" />{p.title}
                </dt>
                <dd className="mt-3 text-[hsl(var(--parchment)/0.68)] leading-relaxed">{p.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Founder */}
      <section className="px-6 md:px-12 pb-28 md:pb-36" aria-labelledby="founder">
        <div className="reveal max-w-5xl mx-auto grid md:grid-cols-[18rem_1fr] gap-10 md:gap-16 items-center rounded-3xl border border-[hsl(var(--gold)/0.25)] p-8 md:p-12">
          <div className="aspect-[4/5] w-full max-w-[18rem] rounded-2xl overflow-hidden border border-[hsl(var(--gold)/0.3)] bg-[hsl(var(--ink-2))] flex items-center justify-center" data-testid="img-founder-slot">
            {FOUNDER_IMAGE_URL ? (
              <img src={asset(FOUNDER_IMAGE_URL)} alt="The founder of 333 Lives" className="w-full h-full object-cover" />
            ) : (
              <span className="font-num text-xs uppercase tracking-[0.3em] text-[hsl(var(--gold)/0.6)]">Founder photo</span>
            )}
          </div>
          <div>
            <p className="font-num text-xs uppercase tracking-[0.3em] text-[hsl(var(--gold)/0.85)]">A note from the founder</p>
            <h2 id="founder" className="mt-4 text-2xl md:text-3xl font-bold">Why I built this</h2>
            <blockquote className="mt-6 text-lg text-[hsl(var(--parchment)/0.78)] leading-relaxed" data-testid="text-founder-note">
              [Founder note placeholder. Replace with a short, personal message about why 333 Lives exists.]
            </blockquote>
            <p className="mt-6 text-sm text-[hsl(var(--parchment)/0.5)]">[Founder name], 333 Lives</p>
          </div>
        </div>
      </section>

      {/* Closing */}
      <section id="app-store-coming-soon" className="px-6 md:px-12 pb-28 text-center">
        <div className="reveal max-w-3xl mx-auto">
          <h2 className="text-3xl md:text-5xl font-extrabold">Start with three.</h2>
          <p className="mt-5 text-[hsl(var(--parchment)/0.68)]">Coming to the App Store. The download link will be available here after release.</p>
          <div className="mt-8 flex justify-center"><AppStoreBadge /></div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
