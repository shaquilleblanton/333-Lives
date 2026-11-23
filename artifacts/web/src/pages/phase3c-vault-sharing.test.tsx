import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mutate = vi.fn();
const invalidate = vi.fn();
const setState = vi.fn();
let stateOverride: unknown = undefined;

vi.mock("react", async (orig) => {
  const real = await orig<typeof import("react")>();
  return {
    ...real,
    useState: (v: unknown) => (stateOverride !== undefined ? [stateOverride, setState] : real.useState(v as never)),
  };
});
vi.mock("@workspace/api-client-react", () => ({
  getGetCircleInvitesQueryKey: (id: number) => ["invites", id],
  getGetCircleMembersQueryKey: (id: number) => ["members", id],
  getGetCirclesQueryKey: () => ["circles"],
  getGetVaultFamilyItemsQueryKey: () => ["vault-family-items"],
  getGetVaultFamilyMembersQueryKey: () => ["vault-family-members"],
  useSetVaultSharing: () => ({ mutate, isPending: false }),
  useAcceptCircleInvite: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: invalidate }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/signed-media", () => ({ SignedImg: () => null }));
vi.mock("@/lib/clerk", () => ({ basePath: "" }));
vi.mock("@clerk/react", () => ({ Show: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("wouter", () => ({
  useParams: () => ({ token: "abcdefghijklmnopqrstuvwxyz012345" }),
  useLocation: () => ["/", vi.fn()],
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/components/logo", () => ({ Logo333: () => null }));
vi.mock("@/lib/invite", () => ({
  clearPendingInvite: vi.fn(), savePendingInvite: vi.fn(), inviteErrorMessage: () => "",
  isTerminalInviteError: () => false, parseInviteInput: (s: string) => s, inviteUrl: vi.fn(), shareOrCopy: vi.fn(),
}));

import { VaultSharingControl } from "./circles";
import InvitePage from "./invite";

const circle = { id: 1, userId: 9, name: "Family", isFamily: true };
const ana = { userId: 5, name: "Ana", peerCircleId: 77 };

type El = React.ReactElement<Record<string, unknown>>;
function findSwitch(node: unknown): El | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) { for (const n of node) { const f = findSwitch(n); if (f) return f; } return null; }
  const el = node as El;
  if (el.props?.role === "switch") return el;
  return findSwitch(el.props?.children);
}
function renderTree(props: Parameters<typeof VaultSharingControl>[0]) {
  stateOverride = null;
  try { return VaultSharingControl(props); } finally { stateOverride = undefined; }
}

beforeEach(() => { mutate.mockReset(); invalidate.mockReset(); setState.mockReset(); });

describe("web Family Vault sharing", () => {
  it("defaults off when the server omits the flag and labels the outgoing grant", () => {
    const html = renderToStaticMarkup(<VaultSharingControl circle={circle} member={ana} onAskShare={vi.fn()} />);
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain("Share my Family Vault items with Ana");
    expect(html).toContain("hasn&#x27;t shared their Vault with you");
  });

  it("shows reverse permission independently of the caller's grant", () => {
    const html = renderToStaticMarkup(<VaultSharingControl circle={circle} member={{ ...ana, vaultSharedWithMe: true }} onAskShare={vi.fn()} />);
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain("Ana shares their Family Vault items with you");
  });

  it("enabling asks for confirmation instead of mutating", () => {
    const ask = vi.fn();
    const sw = findSwitch(renderTree({ circle, member: ana, onAskShare: ask }))!;
    (sw.props.onClick as () => void)();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(mutate).not.toHaveBeenCalled();
  });

  it("disabling mutates only the caller's outgoing grant for that person and invalidates", () => {
    const sw = findSwitch(renderTree({ circle, member: { ...ana, vaultSharingEnabled: true }, onAskShare: vi.fn() }))!;
    (sw.props.onClick as () => void)();
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0][0]).toEqual({ userId: 5, data: { enabled: false } });
    mutate.mock.calls[0][1].onSuccess();
    expect(invalidate.mock.calls.map((c) => c[0].queryKey)).toEqual(
      expect.arrayContaining([["members", 1], ["vault-family-items"], ["vault-family-members"]]),
    );
  });

  it("server failure records an error and never reports the new state", () => {
    const sw = findSwitch(renderTree({ circle, member: { ...ana, vaultSharingEnabled: true }, onAskShare: vi.fn() }))!;
    (sw.props.onClick as () => void)();
    mutate.mock.calls[0][1].onError(new Error("500"));
    expect(setState).toHaveBeenLastCalledWith(false);
    expect(invalidate).not.toHaveBeenCalled();
    const html = renderToStaticMarkup(<VaultSharingControl circle={circle} member={{ ...ana, vaultSharingEnabled: true }} onAskShare={vi.fn()} />);
    expect(html).toContain('aria-checked="true"');
  });
});

describe("web invite copy", () => {
  it("says What's Good and shared events are shared and nothing from the Vault", () => {
    const html = renderToStaticMarkup(<InvitePage />);
    expect(html).toContain("What&#x27;s Good posts and shared events");
    expect(html).toContain("Nothing from either Vault is shared");
  });
});
