import { useState } from "react";
import { useLocation } from "wouter";
import {
  getGetCircleInvitesQueryKey,
  getGetCircleMembersQueryKey,
  getGetCirclesQueryKey,
  getGetVaultFamilyItemsQueryKey,
  getGetVaultFamilyMembersQueryKey,
  useCreateCircle,
  useCreateCircleInvite,
  useGetCircleInvites,
  useGetCircleMembers,
  useGetCircles,
  useLeaveCircle,
  useRemoveCircleMember,
  useRevokeCircleInvite,
  useSetVaultSharing,
} from "@workspace/api-client-react";
import type { Circle, CircleMember } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Home as HomeIcon, Link2, Loader2, LogOut, Share2, UserX, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorRetryView } from "@/components/ui/error-retry-view";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { basePath } from "@/lib/clerk";
import { inviteUrl, parseInviteInput, shareOrCopy } from "@/lib/invite";
import { cn } from "@/lib/utils";
import { SignedImg } from "@/components/signed-media";

type Pending = { kind: "remove" | "leave" | "share"; circle: Circle; member: CircleMember } | null;

function initials(name: string) {
  return name.split(" ").filter(Boolean).map((n) => n[0]).join("").slice(0, 2).toUpperCase() || "?";
}

export function VaultSharingControl({ circle, member, onAskShare }: { circle: Circle; member: CircleMember; onAskShare: () => void }) {
  const qc = useQueryClient();
  const setSharing = useSetVaultSharing();
  const [failed, setFailed] = useState<boolean | null>(null);
  const enabled = member.vaultSharingEnabled === true;
  const theyShare = member.vaultSharedWithMe === true;

  function turnOff() {
    setFailed(null);
    setSharing.mutate({ userId: member.userId, data: { enabled: false } }, {
      onSuccess: () => invalidateVaultSharing(qc, circle.id),
      onError: () => setFailed(false),
    });
  }

  return (
    <div className="pl-12 pb-2 space-y-1">
      <label className="flex items-center gap-3 cursor-pointer">
        <span className="flex-1 text-sm text-foreground">Share my Family Vault items with {member.name}</span>
        {setSharing.isPending && <Loader2 className="w-4 h-4 animate-spin text-primary" />}
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={`Share my Family Vault items with ${member.name}`}
          data-testid={`switch-vault-share-${member.userId}`}
          disabled={setSharing.isPending}
          onClick={() => (enabled ? turnOff() : onAskShare())}
          className={cn("relative w-10 h-6 rounded-full border transition-colors disabled:opacity-50", enabled ? "bg-primary border-primary" : "bg-muted border-border")}
        >
          <span className={cn("absolute top-0.5 left-0.5 w-[18px] h-[18px] rounded-full bg-card transition-transform", enabled && "translate-x-4")} />
        </button>
      </label>
      <p data-testid={`text-vault-share-state-${member.userId}`} className="text-xs text-muted-foreground">
        {enabled ? `On. ${member.name} can see your Family Vault items.` : `Off. ${member.name} can't see anything in your Vault.`}
      </p>
      <p data-testid={`text-vault-shared-with-me-${member.userId}`} className="text-xs text-muted-foreground">
        {theyShare
          ? `${member.name} shares their Family Vault items with you. That's their choice, separate from yours.`
          : `${member.name} hasn't shared their Vault with you. That's their choice, separate from yours.`}
      </p>
      {failed !== null && (
        <button data-testid={`button-retry-vault-share-${member.userId}`} className="text-xs text-red-400 underline" onClick={turnOff}>
          Couldn't update Vault sharing. Nothing changed. Retry
        </button>
      )}
    </div>
  );
}

function invalidateVaultSharing(qc: ReturnType<typeof useQueryClient>, circleId: number) {
  qc.invalidateQueries({ queryKey: getGetCircleMembersQueryKey(circleId) });
  qc.invalidateQueries({ queryKey: getGetVaultFamilyItemsQueryKey() });
  qc.invalidateQueries({ queryKey: getGetVaultFamilyMembersQueryKey() });
}

function CircleCard({ circle, onAsk }: { circle: Circle; onAsk: (p: Pending) => void }) {
  const [open, setOpen] = useState(circle.isFamily);
  const qc = useQueryClient();
  const { toast } = useToast();
  const members = useGetCircleMembers(circle.id, { query: { enabled: open, queryKey: getGetCircleMembersQueryKey(circle.id) } });
  const invites = useGetCircleInvites(circle.id, { query: { enabled: open, queryKey: getGetCircleInvitesQueryKey(circle.id) } });
  const createInvite = useCreateCircleInvite();
  const revoke = useRevokeCircleInvite();
  const [lastLink, setLastLink] = useState<string | null>(null);

  function handleInvite() {
    createInvite.mutate({ id: circle.id }, {
      onSuccess: async (inv) => {
        qc.invalidateQueries({ queryKey: getGetCircleInvitesQueryKey(circle.id) });
        if (!inv.token) return;
        const url = inviteUrl(window.location.origin, basePath, inv.token);
        setLastLink(url);
        const how = await shareOrCopy(`Join my ${circle.name} circle on 333 Lives`, url);
        if (how === "copied") toast({ title: "Invite link copied", description: "Send it to someone you trust. It works once." });
      },
      onError: () => toast({ title: "Couldn't create invite", variant: "destructive" }),
    });
  }

  return (
    <article data-testid={`card-circle-${circle.id}`} className={cn("rounded-2xl border bg-card/40 backdrop-blur-sm", circle.isFamily ? "border-primary/40" : "border-border/50")}>
      <button data-testid={`button-toggle-circle-${circle.id}`} onClick={() => setOpen((o) => !o)} className="w-full flex items-center gap-3 p-5 text-left">
        {circle.isFamily ? <HomeIcon className="w-4 h-4 text-primary" /> : <Users className="w-4 h-4 text-primary" />}
        <span className="font-serif text-xl text-foreground">{circle.name}</span>
        {circle.isFamily && <span className="text-[10px] tracking-[0.14em] uppercase border border-primary/40 text-primary rounded px-1.5 py-0.5 font-subheading">Default</span>}
        <ChevronDown className={cn("w-4 h-4 ml-auto text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="px-5 pb-5 space-y-2">
          {members.isLoading ? (
            <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-2/3" /></div>
          ) : members.isError ? (
            <button className="text-sm text-muted-foreground underline" onClick={() => members.refetch()}>Couldn't load members. Retry</button>
          ) : (members.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground font-subheading py-2">No one here yet. Send a private link to someone you trust.</p>
          ) : (
            <ul className="divide-y divide-border/40">
              {(members.data ?? []).map((m) => (
                <li key={m.userId}>
                <div data-testid={`row-member-${m.userId}`} className="flex items-center gap-3 py-2.5">
                  <div className="w-9 h-9 rounded-full overflow-hidden bg-primary/10 border border-primary/30 flex items-center justify-center text-primary text-xs font-subheading">
                    <SignedImg accessUrl={m.avatarAccessUrl} mediaRef={m.avatarAccessUrl ? { resource: "avatar", id: m.userId } : null} alt={m.name} className="w-full h-full object-cover" fallback={initials(m.name)} />
                  </div>
                  <span className="flex-1 text-foreground">{m.name}</span>
                  <Button variant="ghost" size="sm" data-testid={`button-leave-${m.userId}`} title="Leave their group" onClick={() => onAsk({ kind: "leave", circle, member: m })}>
                    <LogOut className="w-4 h-4" />
                  </Button>
                  <Button variant="ghost" size="sm" data-testid={`button-remove-${m.userId}`} title="Remove connection" className="text-destructive-foreground hover:text-red-400" onClick={() => onAsk({ kind: "remove", circle, member: m })}>
                    <UserX className="w-4 h-4" />
                  </Button>
                </div>
                {circle.isFamily && <VaultSharingControl circle={circle} member={m} onAskShare={() => onAsk({ kind: "share", circle, member: m })} />}
                </li>
              ))}
            </ul>
          )}
          {(invites.data ?? []).map((inv) => (
            <div key={inv.id} data-testid={`row-invite-${inv.id}`} className="flex items-center gap-3 text-sm text-muted-foreground py-1.5">
              <Link2 className="w-4 h-4" />
              <span className="flex-1">Pending link, expires {new Date(inv.expiresAt).toLocaleDateString()}</span>
              <Button variant="ghost" size="sm" data-testid={`button-revoke-${inv.id}`} disabled={revoke.isPending}
                onClick={() => revoke.mutate({ id: circle.id, inviteId: inv.id }, {
                  onSuccess: () => qc.invalidateQueries({ queryKey: getGetCircleInvitesQueryKey(circle.id) }),
                  onError: () => toast({ title: "Couldn't revoke invite", variant: "destructive" }),
                })}>Revoke</Button>
            </div>
          ))}
          {lastLink && <p data-testid={`text-invite-link-${circle.id}`} className="text-xs text-muted-foreground break-all select-all font-mono">{lastLink}</p>}
          <Button variant="outline" data-testid={`button-invite-${circle.id}`} onClick={handleInvite} disabled={createInvite.isPending} className="w-full border-primary/40 text-primary hover:bg-primary/10">
            {createInvite.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Share2 className="w-4 h-4 mr-2" />}
            Invite someone
          </Button>
        </div>
      )}
    </article>
  );
}

export default function Circles() {
  const { data, isLoading, isError, refetch } = useGetCircles();
  const createCircle = useCreateCircle();
  const remove = useRemoveCircleMember();
  const leave = useLeaveCircle();
  const share = useSetVaultSharing();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<Pending>(null);

  const sorted = [...(data ?? [])].sort((a, b) => Number(b.isFamily) - Number(a.isFamily));

  function confirmPending() {
    if (!pending) return;
    const { kind, circle, member } = pending;
    if (kind === "share") {
      share.mutate({ userId: member.userId, data: { enabled: true } }, {
        onSuccess: () => { invalidateVaultSharing(qc, circle.id); setPending(null); },
        onError: () => toast({ title: "Couldn't turn on Vault sharing", description: "Nothing changed. Please try again.", variant: "destructive" }),
      });
      return;
    }
    const done = {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetCircleMembersQueryKey(circle.id) });
        qc.invalidateQueries({ queryKey: getGetCirclesQueryKey() });
        setPending(null);
      },
      onError: () => toast({ title: "Something went wrong", description: "Please try again.", variant: "destructive" }),
    };
    if (kind === "remove") remove.mutate({ id: circle.id, userId: member.userId }, done);
    else leave.mutate({ id: member.peerCircleId }, done);
  }

  return (
    <div className="p-6 md:p-12 max-w-3xl mx-auto w-full space-y-10 animate-in fade-in duration-700 slide-in-from-bottom-4">
      <header className="space-y-2 border-b border-border/50 pb-8">
        <h1 className="text-3xl md:text-4xl font-serif text-foreground">Chosen Family</h1>
        <p className="text-muted-foreground font-subheading">Private groups of people you trust. Every connection is just between the two of you, never a shared roster.</p>
      </header>

      <section className="space-y-4">
        {isLoading ? (
          <><Skeleton className="h-20 w-full rounded-2xl" /><Skeleton className="h-20 w-full rounded-2xl" /></>
        ) : isError ? (
          <ErrorRetryView onRetry={() => refetch()} />
        ) : sorted.map((c) => <CircleCard key={c.id} circle={c} onAsk={setPending} />)}
      </section>

      <div className="grid md:grid-cols-[1.3fr_1fr] gap-6">
        <form
          className="rounded-2xl border border-border/50 bg-card/40 p-5 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const n = name.trim();
            if (!n) return;
            createCircle.mutate({ data: { name: n } }, {
              onSuccess: () => { setName(""); qc.invalidateQueries({ queryKey: getGetCirclesQueryKey() }); },
              onError: () => toast({ title: "Couldn't create group", variant: "destructive" }),
            });
          }}
        >
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground font-subheading">New group</p>
          <Input data-testid="input-circle-name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sunday dinner crew" />
          <Button data-testid="button-create-circle" type="submit" disabled={!name.trim() || createCircle.isPending} className="w-full">
            {createCircle.isPending ? "Creating" : "Create group"}
          </Button>
        </form>
        <form
          className="rounded-2xl border border-border/50 bg-card/40 p-5 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const t = parseInviteInput(code);
            if (!t) { toast({ title: "That code doesn't look right", description: "Paste the full link or code you received." }); return; }
            setLocation(`/invite/${t}`);
          }}
        >
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground font-subheading">Have an invite?</p>
          <Input data-testid="input-invite-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Paste link or code" />
          <Button data-testid="button-open-invite" type="submit" variant="outline" disabled={!code.trim()} className="w-full">Open invite</Button>
        </form>
      </div>

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pending?.kind === "share" ? `Share your Family Vault with ${pending.member.name}?` : pending?.kind === "remove" ? "Remove connection?" : "Leave their group?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.kind === "share"
                ? `${pending.member.name} will be able to see the Vault items you've marked Family. Nothing else in your Vault changes, and this doesn't give you access to theirs. You can turn this off any time.`
                : pending?.kind === "remove"
                ? `This removes ${pending?.member.name} from this group and you from theirs.`
                : `This ends your connection with ${pending?.member.name}. You'll be removed from their group and they'll be removed from yours, and any Vault sharing between you stops.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction data-testid="button-confirm-circle-action" onClick={(e) => { e.preventDefault(); confirmPending(); }}>
              {remove.isPending || leave.isPending || share.isPending ? "Working" : pending?.kind === "share" ? "Share" : pending?.kind === "remove" ? "Remove" : "Leave"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
