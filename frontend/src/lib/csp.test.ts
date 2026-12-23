import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SHELL_SCRIPT_HASHES, contentSecurityPolicy, createNonce } from "./csp";

function directive(policy: string, name: string): string[] | undefined {
  return policy
    .split("; ")
    .map((d) => d.split(" "))
    .find(([n]) => n === name)
    ?.slice(1);
}

describe("contentSecurityPolicy", () => {
  it("production: faqat nonce'li skriptlar, eval yo'q, https majburiy", () => {
    const policy = contentSecurityPolicy("abc", { dev: false, https: true });
    expect(directive(policy, "script-src")).toEqual(["'self'", "'nonce-abc'", ...SHELL_SCRIPT_HASHES.map((h) => `'${h}'`)]);
    expect(policy).not.toContain("unsafe-eval");
    expect(directive(policy, "script-src")).not.toContain("'unsafe-inline'");
    expect(directive(policy, "upgrade-insecure-requests")).toEqual([]);
    expect(directive(policy, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(policy, "object-src")).toEqual(["'none'"]);
  });

  it("dev: eval ruxsat, http'da upgrade yo'q", () => {
    const policy = contentSecurityPolicy("abc", { dev: true, https: false });
    expect(directive(policy, "script-src")).toContain("'unsafe-eval'");
    expect(directive(policy, "upgrade-insecure-requests")).toBeUndefined();
  });
});

describe("createNonce", () => {
  it("har safar yangi, base64", () => {
    const a = createNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(createNonce()).not.toBe(a);
  });
});

describe("SHELL_SCRIPT_HASHES", () => {
  // React yangilansa qobiq skripti o'zgarishi mumkin — unda bu test yiqiladi va hash'ni yangilash kerak bo'ladi
  // (aks holda production'da u skript bloklanib, Suspense bo'laklari kechikib ochilardi).
  it("Next.js runtime'idagi qobiq skriptiga mos", () => {
    const dir = join(process.cwd(), "node_modules/next/dist/compiled/next-server");
    const scripts = new Set<string>();
    for (const file of readdirSync(dir).filter((f) => f.startsWith("app-page") && f.endsWith(".runtime.prod.js"))) {
      for (const match of readFileSync(join(dir, file), "utf8").matchAll(/requestAnimationFrame\(function\(\)\{\$RT=performance\.now\(\)\}\);/g)) {
        scripts.add(match[0]);
      }
    }
    expect(scripts.size).toBeGreaterThan(0);
    for (const script of scripts) {
      expect(SHELL_SCRIPT_HASHES).toContain(`sha256-${createHash("sha256").update(script).digest("base64")}`);
    }
  });
});
