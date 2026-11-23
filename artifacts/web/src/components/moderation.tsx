import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useBlockPulseUser,
  useUnblockPulseUser,
  useReportPulsePost,
  useGetPulseBlocks,
  useGetPulseFeed,
  getGetPulseBlocksQueryKey,
  getGetPulseFeedQueryKey,
} from "@workspace/api-client-react";
import { Flag, Ban, Loader2, UserX } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { ErrorRetryView } from "@/components/ui/error-retry-view";
import { Skeleton } from "@/components/ui/skeleton";

export const REPORT_REASONS = [
  "Spam or misleading",
  "Harassment or bullying",
  "Hate or abuse",
  "Self-harm or safety concern",
  "Sexual or inappropriate content",
  "Something else",
] as const;

/** Server block list only carries userId + createdAt. Resolve a display name
 *  only from data this account already sees (its own feed authors); otherwise
 *  stay honest with "Person #id". */
export function blockedDisplayName(userId: number, known: Map<number, string>): string {
  const name = known.get(userId)?.trim();
  return name ? name : `Person #${userId}`;
}

export function buildReportReason(choice: string, details: string): string {
  const d = details.trim();
  return (d ? `${choice}: ${d}` : choice).slice(0, 2000);
}

export function ReportBlockActions({ postId, userId, authorName }: { postId: number; userId: number; authorName: string }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [reportOpen, setReportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [details, setDetails] = useState("");
  const report = useReportPulsePost();
  const block = useBlockPulseUser();

  const submitReport = () => {
    report.mutate({ id: postId, data: { reason: buildReportReason(reason, details) } }, {
      onSuccess: () => { setReportOpen(false); setDetails(""); toast({ title: "Report sent", description: "Thank you. We'll review this post." }); },
      onError: () => toast({ title: "Could not send report", description: "Please try again.", variant: "destructive" }),
    });
  };
  const submitBlock = () => {
    block.mutate({ userId }, {
      onSuccess: () => {
        setBlockOpen(false);
        qc.invalidateQueries({ queryKey: getGetPulseFeedQueryKey() });
        qc.invalidateQueries({ queryKey: getGetPulseBlocksQueryKey() });
        toast({ title: `${authorName} blocked`, description: "You can unblock them from your Profile." });
      },
      onError: () => toast({ title: "Could not block", description: "Please try again.", variant: "destructive" }),
    });
  };

  return (
    <>
      <button onClick={() => setReportOpen(true)} aria-label={`Report post by ${authorName}`} data-testid={`button-report-${postId}`}
        className="min-w-11 min-h-11 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted/50 transition-colors">
        <Flag className="w-3.5 h-3.5" />
      </button>
      <button onClick={() => setBlockOpen(true)} aria-label={`Block ${authorName}`} data-testid={`button-block-${postId}`}
        className="min-w-11 min-h-11 flex items-center justify-center text-muted-foreground hover:text-destructive rounded-lg hover:bg-muted/50 transition-colors">
        <Ban className="w-3.5 h-3.5" />
      </button>

      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">Report this post</DialogTitle>
            <DialogDescription>Choose the reason that fits best.</DialogDescription>
          </DialogHeader>
          <fieldset className="space-y-2" aria-label="Report reason">
            {REPORT_REASONS.map((r) => (
              <label key={r} className="flex items-center gap-3 min-h-11 px-3 rounded-lg border border-border/50 cursor-pointer text-sm">
                <input type="radio" name="report-reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
                {r}
              </label>
            ))}
          </fieldset>
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1800} rows={3}
            aria-label="Additional details (optional)" placeholder="Additional details (optional)"
            className="w-full rounded-lg border border-border bg-background p-3 text-sm" />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReportOpen(false)}>Cancel</Button>
            <Button onClick={submitReport} disabled={report.isPending} data-testid="button-submit-report">
              {report.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Send report"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={blockOpen} onOpenChange={setBlockOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">Block {authorName}?</DialogTitle>
            <DialogDescription>Their posts will be hidden from your feed. You can unblock them any time from Profile.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBlockOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={submitBlock} disabled={block.isPending} data-testid="button-confirm-block">
              {block.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Block"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function BlockedPeopleCard() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: blocks, isLoading, isError, refetch } = useGetPulseBlocks();
  const { data: feed } = useGetPulseFeed();
  const unblock = useUnblockPulseUser();
  const known = new Map<number, string>();
  for (const p of feed ?? []) if (!p.isOwn) known.set(p.userId, p.authorName);

  return (
    <section aria-labelledby="blocked-heading" className="bg-card/30 border border-border/50 p-6 rounded-2xl">
      <h3 id="blocked-heading" className="text-sm font-subheading uppercase tracking-wider text-primary mb-4 flex items-center gap-2">
        <UserX className="w-4 h-4" /> Blocked People
      </h3>
      {isLoading ? <Skeleton className="h-11 w-full" /> : isError ? (
        <ErrorRetryView onRetry={() => refetch()} />
      ) : !blocks?.length ? (
        <p className="text-sm text-muted-foreground">You haven't blocked anyone.</p>
      ) : (
        <ul className="space-y-2">
          {blocks.map((b) => (
            <li key={b.userId} className="flex items-center justify-between gap-3 min-h-11" data-testid={`row-blocked-${b.userId}`}>
              <div>
                <p className="text-sm text-foreground">{blockedDisplayName(b.userId, known)}</p>
                <p className="text-xs text-muted-foreground">Blocked {new Date(b.createdAt).toLocaleDateString()}</p>
              </div>
              <Button variant="outline" size="sm" className="min-h-11" disabled={unblock.isPending}
                aria-label={`Unblock ${blockedDisplayName(b.userId, known)}`}
                onClick={() => unblock.mutate({ userId: b.userId }, {
                  onSuccess: () => {
                    qc.invalidateQueries({ queryKey: getGetPulseBlocksQueryKey() });
                    qc.invalidateQueries({ queryKey: getGetPulseFeedQueryKey() });
                    toast({ title: "Unblocked" });
                  },
                  onError: () => toast({ title: "Could not unblock", variant: "destructive" }),
                })}>
                Unblock
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
