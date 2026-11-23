import { useState } from "react";
import { useDeleteMe } from "@workspace/api-client-react";
import { useClerk } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { basePath } from "@/lib/clerk";
import { clearSignedMedia } from "@/lib/signed-media-core";

export const DELETE_CONFIRMATION_WORD = "DELETE";

export function isDeleteConfirmationValid(value: string): boolean {
  return value.trim() === DELETE_CONFIRMATION_WORD;
}

export function describeDeleteError(err: unknown): string {
  const e = err as { status?: number; data?: { error?: string; message?: string } | null; message?: string } | null;
  const detail = e?.data?.error || e?.data?.message || e?.message;
  const status = e?.status ? ` (status ${e.status})` : "";
  return `Your account was not deleted${status}. ${detail ? `${detail}. ` : ""}Please try again, or email support@333lives.app and we will complete it for you.`;
}

export function DeleteAccountCard() {
  const deleteMe = useDeleteMe();
  const { signOut } = useClerk();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const valid = isDeleteConfirmationValid(confirm);

  const onDelete = () => {
    if (!valid || deleteMe.isPending) return;
    setError(null);
    deleteMe.mutate(undefined, {
      onSuccess: async () => {
        queryClient.clear();
        clearSignedMedia();
        try { localStorage.clear(); sessionStorage.clear(); } catch { /* storage may be unavailable */ }
        await signOut({ redirectUrl: basePath || "/" });
      },
      onError: (err) => setError(describeDeleteError(err)),
    });
  };

  return (
    <section className="border border-destructive/40 rounded-2xl p-6 bg-destructive/5" aria-labelledby="delete-account-h" data-testid="card-delete-account">
      <h2 id="delete-account-h" className="text-lg font-serif text-foreground flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-destructive" aria-hidden="true" />
        Delete account
      </h2>
      <p className="text-sm text-muted-foreground mt-2">
        Permanently deletes your account and the records in it, clears this browser's app data, and signs you out. This cannot be undone.
      </p>
      {!open ? (
        <Button variant="outline" className="mt-4 border-destructive/50 text-destructive hover:bg-destructive/10" onClick={() => setOpen(true)} data-testid="button-start-delete-account">
          <Trash2 className="w-4 h-4 mr-2" /> Delete account
        </Button>
      ) : (
        <div className="mt-4 space-y-3">
          <label htmlFor="delete-confirm" className="text-sm text-foreground block">
            Type <span className="font-mono font-semibold">{DELETE_CONFIRMATION_WORD}</span> to confirm.
          </label>
          <Input
            id="delete-confirm"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="max-w-xs font-mono"
            data-testid="input-delete-confirm"
          />
          {error && (
            <p role="alert" className="text-sm text-destructive" data-testid="text-delete-error">{error}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => { setOpen(false); setConfirm(""); setError(null); }} disabled={deleteMe.isPending} data-testid="button-cancel-delete-account">
              Cancel
            </Button>
            <Button onClick={onDelete} disabled={!valid || deleteMe.isPending} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" data-testid="button-confirm-delete-account">
              {deleteMe.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Trash2 className="w-4 h-4 mr-2" />}
              Permanently delete
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
