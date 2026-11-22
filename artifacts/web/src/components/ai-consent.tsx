import { getGetAiSettingsQueryKey, useGetAiSettings, useUpdateAiSettings } from "@workspace/api-client-react";
import type { AiSettings } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";

export const AI_CONSENT_COPY =
  "Coach uses Claude by Anthropic. It sees your name, streak, habits and goals, never your Vault, letters or recordings.";

/** Profile control: off keeps consent; first enable always shows the consent copy. */
export function AiSettingsCard() {
  const { data, isLoading } = useGetAiSettings();
  const update = useUpdateAiSettings();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [asking, setAsking] = useState(false);

  const save = (body: { enabled?: boolean; consent?: boolean }) =>
    update.mutate({ data: body }, {
      onSuccess: (s: AiSettings) => { qc.setQueryData(getGetAiSettingsQueryKey(), s); setAsking(false); },
      onError: () => toast({ title: "Couldn't update Coach", description: "Please try again.", variant: "destructive" }),
    });

  const on = !!data?.enabled && !!data?.consentAt;

  function onToggle(next: boolean) {
    if (!next) return save({ enabled: false });
    if (data?.consentAt) return save({ enabled: true });
    setAsking(true);
  }

  return (
    <section data-testid="card-ai-settings" className="bg-card/40 border border-border/50 rounded-2xl p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-serif text-xl text-foreground">AI Coach</h2>
          <p className="text-sm text-muted-foreground font-subheading">
            {data?.consentAt ? "Uses Claude by Anthropic. Never sees your Vault, letters or recordings." : "Off until you agree to how it works."}
          </p>
        </div>
        <Switch data-testid="switch-ai-enabled" checked={on} disabled={isLoading || update.isPending} onCheckedChange={onToggle} />
      </div>
      {asking ? (
        <div data-testid="ai-consent-card" className="rounded-xl border border-primary/40 bg-primary/5 p-5 space-y-4">
          <div className="flex items-center gap-2 text-primary text-xs uppercase tracking-[0.14em] font-subheading">
            <ShieldCheck className="w-4 h-4" /> Before we begin
          </div>
          <p className="font-serif text-lg leading-relaxed text-foreground">{AI_CONSENT_COPY}</p>
          <div className="flex gap-3">
            <Button data-testid="button-ai-consent-accept" disabled={update.isPending} onClick={() => save({ consent: true, enabled: true })}>
              I understand, turn on Coach
            </Button>
            <Button variant="ghost" data-testid="button-ai-consent-cancel" onClick={() => setAsking(false)}>Not now</Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
