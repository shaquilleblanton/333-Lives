import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "wouter";
import { APP_STORE_URL, COMPANY_NAME, COPYRIGHT_YEAR, PUBLISH_DATE, asset } from "@/lib/site";

export function AppStoreBadge({ className = "" }: { className?: string }) {
  return (
    <a
      href={APP_STORE_URL}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="link-app-store"
      aria-label="Download 333 Lives on the App Store"
      className={`group inline-flex items-center gap-3 rounded-xl border border-[hsl(var(--gold)/0.55)] bg-[hsl(var(--ink))] px-5 py-2.5 text-[hsl(var(--parchment))] transition-[transform,border-color] duration-300 hover:-translate-y-0.5 hover:border-[hsl(var(--gold))] ${className}`}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-7 w-7 fill-current">
        <path d="M16.37 12.6c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.78-3.32-1.8-1.41-.14-2.76.83-3.47.83-.72 0-1.82-.81-3-.79-1.54.02-2.96.9-3.75 2.27-1.6 2.78-.41 6.89 1.15 9.14.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74 1.38 0 1.77.74 2.98.72 1.23-.02 2.01-1.12 2.76-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.39-.92-2.41-3.66zM14.1 5.86c.63-.77 1.06-1.83.94-2.89-.91.04-2.01.61-2.66 1.37-.58.67-1.09 1.75-.96 2.79 1.02.08 2.05-.52 2.68-1.27z" />
      </svg>
      <span className="flex flex-col leading-none text-left">
        <span className="text-[10px] tracking-wide opacity-75">Download on the</span>
        <span className="font-expanded text-[17px] font-semibold mt-1">App Store</span>
      </span>
    </a>
  );
}

const FOOTER_LINKS = [
  { href: "/help", label: "Help" },
  { href: "/support", label: "Support" },
  { href: "/privacy-policy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
];

export function PublicFooter() {
  return (
    <footer className="border-t border-[hsl(var(--gold)/0.18)] px-6 md:px-12 py-12" data-testid="footer-public">
      <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-8">
        <div className="flex items-center gap-4">
          <img src={asset("/assets/logo-mark.png")} alt="" width={44} height={44} className="h-11 w-11 object-contain" />
          <AppStoreBadge />
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-7 gap-y-3 text-sm">
          {FOOTER_LINKS.map((l) => (
            <Link key={l.href} href={l.href} data-testid={`link-footer-${l.label.toLowerCase()}`} className="text-[hsl(var(--parchment)/0.7)] hover:text-[hsl(var(--gold))] transition-colors">
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
      <p className="max-w-6xl mx-auto mt-10 text-xs text-[hsl(var(--parchment)/0.45)]" data-testid="text-copyright">
        &copy; <span className="font-num">{COPYRIGHT_YEAR}</span> {COMPANY_NAME}. All rights reserved.
      </p>
    </footer>
  );
}

export function PublicHeader({ right }: { right?: ReactNode }) {
  return (
    <header className="flex items-center justify-between px-6 md:px-12 py-5">
      <Link href="/" className="flex items-center gap-3" data-testid="link-home" aria-label="333 Lives home">
        <img src={asset("/assets/logo-mark.png")} alt="" width={40} height={40} className="h-10 w-10 object-contain" />
        <span className="font-expanded text-sm font-semibold tracking-[0.18em] text-[hsl(var(--gold))]">333 LIVES</span>
      </Link>
      {right}
    </header>
  );
}

/** Adds .is-visible to .reveal elements as they scroll into view. */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const els = Array.from(root.querySelectorAll<HTMLElement>(".reveal"));
    if (typeof IntersectionObserver === "undefined") {
      els.forEach((e) => e.classList.add("is-visible"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((en) => {
        if (en.isIntersecting) { en.target.classList.add("is-visible"); io.unobserve(en.target); }
      }),
      { threshold: 0.15 },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return ref;
}

export function LegalShell({ title, eyebrow, children, showDate = true }: { title: string; eyebrow: string; children: ReactNode; showDate?: boolean }) {
  return (
    <div className="public-site min-h-[100dvh] flex flex-col">
      <PublicHeader />
      <div className="gold-rule" />
      <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-14 md:py-20 rise-in [&_a]:text-[hsl(var(--gold))] [&_strong]:text-[hsl(var(--parchment))] [&_h3]:text-[hsl(var(--gold-soft))] [&_h3]:text-sm">
        <p className="font-num text-xs uppercase tracking-[0.3em] text-[hsl(var(--gold)/0.8)]">{eyebrow}</p>
        <h1 className="mt-3 text-3xl md:text-5xl font-bold text-[hsl(var(--parchment))]">{title}</h1>
        {showDate && (
          <p className="mt-4 text-sm text-[hsl(var(--parchment)/0.55)]">
            Effective date: <span className="font-num" data-testid="text-publish-date">{PUBLISH_DATE}</span> · {COMPANY_NAME} · North Carolina, USA
          </p>
        )}
        <div className="mt-6">{children}</div>
      </main>
      <PublicFooter />
    </div>
  );
}
