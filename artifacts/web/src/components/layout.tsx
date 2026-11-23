import { useState } from "react";
import { Link, useLocation } from "wouter";
import { 
  Home, 
  Clock, 
  Lock, 
  Sprout, 
  CalendarDays, 
  User,
  Heart,
  Users,
  Calendar,
  Mail,
  Dumbbell,
  ListChecks,
  Mic,
  MessageSquare,
  MoreHorizontal,
  X,
  GitBranch,
  BookOpen,
  CalendarRange,
  Zap,
  Images,
  Link2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo333 } from "@/components/logo";
import { useGetMe } from "@workspace/api-client-react";
import { SignedImg } from "@/components/signed-media";
import { useLocalDayRollover } from "@/lib/today";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/tasks", label: "Tasks", icon: ListChecks },
  { href: "/future", label: "Future", icon: Clock },
  { href: "/vault", label: "Vault", icon: Lock },
  { href: "/growth", label: "Growth", icon: Sprout },
  { href: "/gratitude", label: "Gratitude", icon: Heart },
  { href: "/people", label: "People", icon: Users },
  { href: "/circles", label: "Chosen Family", icon: Link2 },
  { href: "/legacy-letters", label: "Legacy Letters", icon: Mail },
  { href: "/workouts", label: "Workouts", icon: Dumbbell },
  { href: "/memos", label: "Voice Memos", icon: Mic },

  { href: "/family-tree", label: "Family Tree", icon: GitBranch },
  { href: "/pulse", label: "What's Good", icon: Zap },
  { href: "/memories", label: "Memories", icon: Images },
  { href: "/timeline", label: "Life Timeline", icon: CalendarRange },
  { href: "/story", label: "Tell Your Story", icon: BookOpen },
  { href: "/community", label: "Community", icon: Calendar },
  { href: "/calendar", label: "My Calendar", icon: CalendarDays },
  { href: "/feedback", label: "Feedback", icon: MessageSquare },
  { href: "/profile", label: "Profile", icon: User },
];

// The few destinations that live directly in the mobile bottom bar; the rest
// are reachable through the "More" drawer to avoid a cramped, unreadable nav.
const MOBILE_PRIMARY = ["/", "/tasks", "/growth", "/people"];

function SidebarUserCard() {
  const { data: me } = useGetMe();
  if (!me) return null;
  return (
    <Link
      href="/profile"
      className="flex items-center gap-3 px-3 py-2.5 rounded-md hover:bg-muted/50 transition-colors group"
    >
      <div className="w-9 h-9 rounded-full overflow-hidden border border-border shrink-0 bg-muted/50">
        {me.avatarUrl || me.avatarAccessUrl ? (
          <SignedImg accessUrl={me.avatarAccessUrl} legacyPath={me.avatarUrl} mediaRef={{ resource: "avatar", id: me.id }} alt={me.name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-primary font-serif text-sm">
            {me.name?.charAt(0)?.toUpperCase() ?? <User className="w-4 h-4 text-muted-foreground" />}
          </div>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-subheading text-foreground group-hover:text-primary transition-colors truncate">{me.name}</p>
        <p className="text-xs text-muted-foreground font-subheading">View profile</p>
      </div>
    </Link>
  );
}

// Shown during the last few days of each month to nudge members to submit
// feedback before the owner's end-of-month update pass. Dismissal is
// remembered per calendar month.
function FeedbackNudgeBanner() {
  const [location] = useLocation();
  const now = new Date();
  const monthKey = `feedback-nudge-dismissed-${now.getFullYear()}-${now.getMonth() + 1}`;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(monthKey) === "1";
    } catch {
      return true;
    }
  });

  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const isMonthEnd = now.getDate() > lastDay - 4;

  if (!isMonthEnd || dismissed || location === "/feedback") return null;

  const dismiss = () => {
    try {
      localStorage.setItem(monthKey, "1");
    } catch {
      // Private-mode storage failures just mean the banner reappears.
    }
    setDismissed(true);
  };

  return (
    <div className="flex items-center gap-3 bg-primary/10 border-b border-primary/20 px-4 py-2.5 text-sm">
      <MessageSquare className="w-4 h-4 text-primary shrink-0" />
      <p className="text-foreground/90 flex-1 min-w-0">
        Monthly updates are coming — <span className="hidden sm:inline">got an idea or found a bug? </span>
        <Link href="/feedback" className="text-primary underline underline-offset-2 hover:text-primary/80">
          Send feedback
        </Link>{" "}
        before the end of the month.
      </p>
      <button onClick={dismiss} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground p-1 shrink-0">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

const LEGAL_LINKS = [
  { href: "/help", label: "Help" },
  { href: "/support", label: "Support" },
  { href: "/privacy-policy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
];

function LegalLinks({ className }: { className?: string }) {
  return (
    <nav aria-label="Help and legal" className={cn("flex flex-wrap gap-x-3 gap-y-1 text-xs", className)}>
      {LEGAL_LINKS.map((l) => (
        <Link key={l.href} href={l.href} data-testid={`link-legal-${l.label.toLowerCase()}`} className="text-muted-foreground hover:text-primary transition-colors">
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  useLocalDayRollover();

  const primaryItems = MOBILE_PRIMARY
    .map((href) => NAV_ITEMS.find((i) => i.href === href))
    .filter((i): i is (typeof NAV_ITEMS)[number] => Boolean(i));
  const isPrimary = (href: string) => MOBILE_PRIMARY.includes(href);
  const moreActive = !isPrimary(location) && location !== "/";

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-64 flex-col border-r border-border bg-card p-6 gap-8">
        <div className="flex items-center justify-center px-2">
          <Logo333 size="md" />
        </div>
        
        <nav className="flex-1 flex flex-col gap-2">
          {NAV_ITEMS.map((item) => {
            const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href));
            return (
              <Link 
                key={item.href} 
                href={item.href}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-md transition-all duration-300 font-subheading text-sm",
                  isActive 
                    ? "bg-primary/10 text-primary" 
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                )}
              >
                <item.icon className={cn("w-4 h-4", isActive ? "text-primary" : "text-muted-foreground")} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border pt-4">
          <SidebarUserCard />
          <LegalLinks className="mt-3 px-3" />
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0 overflow-y-auto">
        <FeedbackNudgeBanner />
        {children}
      </main>

      {/* Mobile "More" drawer */}
      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-0 bg-background/70 backdrop-blur-sm animate-in fade-in duration-200" />
          <div
            className="relative bg-card border-t border-border rounded-t-2xl p-5 pb-24 animate-in slide-in-from-bottom duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <span className="font-serif text-lg text-foreground">All Sections</span>
              <button onClick={() => setMoreOpen(false)} className="text-muted-foreground hover:text-foreground p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <LegalLinks className="mb-4" />
            <div className="grid grid-cols-3 gap-3">
              {NAV_ITEMS.filter((i) => !isPrimary(i.href)).map((item) => {
                const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      "flex flex-col items-center justify-center gap-2 rounded-xl border p-4 transition-colors text-center",
                      isActive ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-background/40 text-muted-foreground"
                    )}
                  >
                    <item.icon className="w-5 h-5" />
                    <span className="text-[11px] font-subheading leading-tight">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 h-16 border-t border-border bg-card/95 backdrop-blur-md z-50 flex items-center justify-around px-2">
        {primaryItems.map((item) => {
          const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href));
          return (
            <Link 
              key={item.href} 
              href={item.href}
              className={cn(
                "flex flex-col items-center justify-center gap-1 w-full h-full transition-colors",
                isActive ? "text-primary" : "text-muted-foreground"
              )}
            >
              <item.icon className="w-5 h-5" />
              <span className="text-[10px] font-subheading">{item.label}</span>
            </Link>
          );
        })}
        <button
          onClick={() => setMoreOpen(true)}
          className={cn(
            "flex flex-col items-center justify-center gap-1 w-full h-full transition-colors",
            moreActive ? "text-primary" : "text-muted-foreground"
          )}
        >
          <MoreHorizontal className="w-5 h-5" />
          <span className="text-[10px] font-subheading">More</span>
        </button>
      </nav>
    </div>
  );
}
