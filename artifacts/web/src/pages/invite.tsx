import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { Show } from "@clerk/react";
import { getGetCirclesQueryKey, useAcceptCircleInvite } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo333 } from "@/components/logo";
import { clearPendingInvite, inviteErrorMessage, isTerminalInviteError, parseInviteInput, savePendingInvite } from "@/lib/invite";

function statusOf(err: unknown): number | undefined {
  return err && typeof err === "object" && "status" in err ? (err as { status: number }).status : undefined;
}

export default function InvitePage() {
  const params = useParams<{ token?: string }>();
  const token = parseInviteInput(params.token ?? "");
  const accept = useAcceptCircleInvite();
  const qc = useQueryClient();
  const [, setLocation] = useLocation();
  const [done, setDone] = useState(false);

  // Keep the token through sign-in / sign-up (consumed by the home gate after auth).
  useEffect(() => { if (token) savePendingInvite(token); }, [token]);

  const status = statusOf(accept.error);
  const errMsg = inviteErrorMessage(status);

  return (
    <div className="min-h-[100dvh] bg-background flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-primary/30 bg-card/60 p-8 space-y-6 text-center animate-in fade-in slide-in-from-bottom-4 duration-700">
        <div className="flex justify-center"><Logo333 /></div>
        <Users className="w-8 h-8 text-primary mx-auto" />
        <h1 className="font-serif text-3xl text-foreground">{done ? "You're connected" : "You've been invited"}</h1>
        <p className="text-muted-foreground font-subheading">
          {done
            ? "You now share a private two-way connection. You'll each see the other in your own groups. Nothing from your Vault is shared unless you turn it on for this person in Chosen Family."
            : "Someone wants to add you to their chosen family on 333 Lives. Accepting creates a private connection between the two of you."}
        </p>
        {!done && (
          <p data-testid="text-invite-sharing" className="text-sm text-muted-foreground">
            Joining shares your What's Good posts and shared events with each other. Nothing from either Vault is shared unless each of you separately turns it on.
          </p>
        )}
        {!token ? (
          <p data-testid="text-invite-invalid" className="text-sm text-muted-foreground">This invite link looks incomplete. Ask for a new one.</p>
        ) : done ? (
          <Button data-testid="button-invite-done" className="w-full" onClick={() => setLocation("/circles")}>See my circles</Button>
        ) : (
          <>
            <Show when="signed-in">
              <Button
                data-testid="button-accept-invite"
                className="w-full"
                disabled={accept.isPending}
                onClick={() => accept.mutate({ data: { token } }, {
                  onSuccess: () => { clearPendingInvite(); setDone(true); qc.invalidateQueries({ queryKey: getGetCirclesQueryKey() }); },
                  onError: (e) => { if (isTerminalInviteError(statusOf(e))) clearPendingInvite(); },
                })}
              >
                {accept.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Accept invite"}
              </Button>
              {accept.isError && <p data-testid="text-invite-error" className="text-sm text-red-400">{errMsg}</p>}
            </Show>
            <Show when="signed-out">
              <div className="space-y-3">
                <Link href="/sign-in" data-testid="link-invite-signin" className="block w-full rounded-md bg-primary text-primary-foreground py-2.5 font-subheading hover:bg-primary/90">Sign in to accept</Link>
                <Link href="/sign-up" data-testid="link-invite-signup" className="block text-sm text-primary hover:underline">New here? Create an account</Link>
              </div>
            </Show>
          </>
        )}
      </div>
    </div>
  );
}
