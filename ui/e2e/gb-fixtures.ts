// SPDX-License-Identifier: MIT OR Apache-2.0
// Fixtures for the Graph Browser's whole-stack tests, made through the operate surface as alice (the
// sandbox has no reset and one server serves the whole run): a hub, a use case that many solutions
// address through the declared AddSolution action, in batches of at most 100 (CONTRACT-009).
import { type APIRequestContext, expect } from "@playwright/test";
import { ORIGIN } from "./acceptance";

const ALICE = { "x-arras-user": "alice", origin: ORIGIN };

async function post(request: APIRequestContext, path: string, data: unknown) {
  return request.post(`/api/operate${path}`, { data, headers: ALICE });
}

async function exists(request: APIRequestContext, query: string, field: string): Promise<boolean> {
  const r = await request.post("/api/console/graphql/catalog", {
    data: { query },
    headers: ALICE,
  });
  const body = (await r.json()) as { data?: Record<string, unknown> };
  return !!body.data?.[field];
}

/** A use case `code` addressed by `n` solutions named "<prefix> 000" and on; made once per run. */
export async function ensureHub(
  request: APIRequestContext,
  code: string,
  n: number,
  prefix = "Hub solution",
) {
  if (await exists(request, `{ useCase(key: "${code}") { key } }`, "useCase")) return;
  const made = await post(request, "/actions/catalog/AddUseCase/invoke", {
    inputs: { code, name: `Hub use case ${n}`, workArea: "hub" },
  });
  expect(made.status(), await made.text()).toBe(200);
  for (let from = 0; from < n; from += 100) {
    const items = Array.from({ length: Math.min(100, n - from) }, (_, k) => {
      const i = from + k;
      return {
        code: `${code}-s${String(i).padStart(3, "0")}`,
        name: `${prefix} ${String(i).padStart(3, "0")}`,
        useCase: code,
      };
    });
    const r = await post(request, "/actions/catalog/AddSolution/batch", { items, atomic: true });
    expect(r.status(), await r.text()).toBe(200);
  }
}

/** One solution with a launch URL, long text and every format the page renders. */
export async function ensureUseCase(
  request: APIRequestContext,
  code: string,
  name: string,
  workArea: string,
) {
  if (await exists(request, `{ useCase(key: "${code}") { key } }`, "useCase")) return;
  const r = await post(request, "/actions/catalog/AddUseCase/invoke", {
    inputs: { code, name, workArea },
  });
  expect(r.status(), await r.text()).toBe(200);
}

export async function control(request: APIRequestContext, data: Record<string, unknown>) {
  const r = await request.post("/api/dev/control", { data, headers: { origin: ORIGIN } });
  expect(r.status(), await r.text()).toBe(200);
}

/**
 * Run `fn` while bob holds only the `keep` modes on `catalog`. The sandbox's operators are alice, bob
 * and root; carol and dave are not (CONTRACT-010), so an operator with less access is bob with some
 * of it revoked, granted back afterwards.
 */
export async function asBob(
  request: APIRequestContext,
  keep: ("read" | "write" | "journal")[],
  fn: () => Promise<void>,
) {
  const revoked = (["read", "write", "journal"] as const).filter((m) => !keep.includes(m));
  await control(request, { op: "revoke", user: "bob", module: "catalog", modes: revoked });
  try {
    await fn();
  } finally {
    await control(request, { op: "grant", user: "bob", module: "catalog", modes: revoked });
  }
}
