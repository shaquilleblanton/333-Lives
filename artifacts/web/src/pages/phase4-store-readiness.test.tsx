import type React from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Router } from "wouter";

vi.mock("@workspace/api-client-react", () => ({ useDeleteMe: () => ({}) }));
vi.mock("@clerk/react", () => ({ useClerk: () => ({}) }));
vi.mock("@/lib/clerk", () => ({ basePath: "" }));

import { describeDeleteError, isDeleteConfirmationValid } from "@/components/delete-account";
import Landing from "./landing";
import PrivacyPolicy from "./privacy-policy";
import Terms from "./terms";
import Support from "./support";
import Help from "./help";
import { APP_STORE_URL, COMPANY_NAME } from "@/lib/site";

const pages = { Landing, PrivacyPolicy, Terms, Support, Help };
const html = (C: () => React.ReactElement) => renderToStaticMarkup(<Router ssrPath="/"><C /></Router>);

describe("account deletion confirmation", () => {
  it("requires exactly DELETE", () => {
    expect(isDeleteConfirmationValid("DELETE")).toBe(true);
    expect(isDeleteConfirmationValid("  DELETE ")).toBe(true);
    expect(isDeleteConfirmationValid("delete")).toBe(false);
    expect(isDeleteConfirmationValid("DELET")).toBe(false);
    expect(isDeleteConfirmationValid("")).toBe(false);
  });
  it("produces an explicit error that says the account was not deleted", () => {
    const msg = describeDeleteError({ status: 500, data: { error: "Server error" } });
    expect(msg).toContain("not deleted");
    expect(msg).toContain("500");
    expect(msg).toContain("support@333lives.app");
  });
});

describe("public copy", () => {
  it("landing has headline, badge constant, sign-in, and footer", () => {
    const h = html(Landing);
    expect(h).toContain("Three intentions.");
    expect(h).toContain("Every single day.");
    expect(h).toContain(APP_STORE_URL);
    expect(h).toContain('href="/sign-in"');
    expect(h).toContain(`2027</span> ${COMPANY_NAME}.`);
    for (const href of ["/help", "/support", "/privacy-policy", "/terms"]) expect(h).toContain(`href="${href}"`);
  });

  it.each(Object.entries(pages))("%s avoids banned or inaccurate claims", (_n, C) => {
    const h = html(C).toLowerCase();
    for (const bad of ["enterprises. llc", "333lives.com", "android", "google play", "play store", "forever", "subscription fee"]) {
      expect(h).not.toContain(bad);
    }
    expect(h).not.toMatch(/(?<!not )end-to-end encrypt/);
  });

  it("legal pages carry the publish date placeholder and consistent deletion + AI copy", () => {
    const p = html(PrivacyPolicy);
    expect(p).toContain("{{PUBLISH_DATE}}");
    expect(p).toContain("Delete account");
    expect(p).toContain("never receives your Vault");
    expect(p).toContain("16");
    expect(html(Terms)).toContain("does not currently offer subscriptions");
    expect(html(Help)).toContain("Delete account");
    expect(html(Support)).toContain("Delete account");
  });
});

describe("index.html SEO", () => {
  const index = readFileSync(path.resolve(__dirname, "../../index.html"), "utf8");
  it("has smart banner, canonical, absolute OG, icons, manifest and allows zoom", () => {
    expect(index).toContain('content="app-id=6791305774"');
    expect(index).toContain('<link rel="canonical" href="https://333lives.app/"');
    expect(index).toContain('og:url" content="https://333lives.app/"');
    expect(index).toMatch(/og:image" content="https:\/\/333lives\.app\//);
    expect(index).toContain("apple-touch-icon.png");
    expect(index).toContain("site.webmanifest");
    expect(index).toContain('name="theme-color"');
    expect(index).not.toContain("favicon.svg");
    expect(index).not.toContain("maximum-scale");
  });
});

import { AI_DATA_DISCLOSURE, INVITE_DISCLOSURE, VAULT_SHARING_DISCLOSURE } from "@/lib/public-copy";

const decode = (s: string) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

describe("public copy accuracy (phase 4 review)", () => {
  it.each(Object.entries(pages))("%s never mentions Pulse or Chosen Family", (_n, C) => {
    const h = html(C);
    expect(h).not.toMatch(/pulse/i);
    expect(h).not.toMatch(/chosen family/i);
    expect(h).not.toMatch(/family group/i);
  });

  it.each(Object.entries(pages))("%s makes no automatic family grant or emailed-invitation claims", (_n, C) => {
    const h = decode(html(C)).toLowerCase();
    expect(h).not.toMatch(/accepted (your )?family invitation/);
    expect(h).not.toMatch(/visible to (people|everyone) who (have )?accepted/);
    expect(h).not.toMatch(/(?<!not )(receive|send|sends|sent) (an |the )?(invitation )?email/);
    expect(h).not.toContain("until you revoke");
    expect(h).not.toContain("do not train");
  });

  it("privacy, help and support share the exact AI, invite and Vault wording", () => {
    for (const C of [PrivacyPolicy, Help, Support]) {
      const h = decode(html(C));
      expect(h).toContain(AI_DATA_DISCLOSURE);
      expect(h).toContain(INVITE_DISCLOSURE);
      expect(h).toContain(VAULT_SHARING_DISCLOSURE);
    }
    expect(decode(html(Terms))).toContain(VAULT_SHARING_DISCLOSURE);
    expect(decode(html(Help))).toContain("My Circles");
  });

  it("keeps the no-subscription and pricing-notice terms", () => {
    const t = html(Terms);
    expect(t).toContain("does not currently offer subscriptions");
    expect(t).toContain("notice before any charge applies");
  });
});
