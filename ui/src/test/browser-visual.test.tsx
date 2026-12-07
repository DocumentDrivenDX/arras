// SPDX-License-Identifier: MIT OR Apache-2.0
// Fenced `umf-visual` blocks of the `markdown` format are drawn as diagrams (ADR-032): the fence language is
// kept, the block is a UMF document read by `umf-visual` and drawn by its Lini renderer, the diagram is named
// and its source stays reachable, and a diagram that cannot be drawn is the code block it was. The library and
// its WASM runtime need a real browser, so they are stood in for here; the built host is checked in e2e-static.
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const lib = vi.hoisted(() => ({
  readVisualDocument: vi.fn(),
  getVisual: vi.fn(),
  renderLiniPresentation: vi.fn(),
}));
vi.mock("@documentdrivendx/umf-visual", () => ({
  readVisualDocument: lib.readVisualDocument,
  getVisual: lib.getVisual,
}));
vi.mock("@documentdrivendx/umf-visual/renderers/lini", () => ({
  renderLiniPresentation: lib.renderLiniPresentation,
}));

import { MarkdownText } from "../browser/MarkdownText";
import { parseMarkdown } from "../browser/markdown";

const SRC = 'umf: "0.10.0"\nid: visual:ingest-flow\nextensions: {}';
const md = (src = SRC) => `Before\n\n\`\`\`umf-visual\n${src}\n\`\`\`\n\nAfter`;
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" data-test="drawn"><script>x()</script><g onclick="x()"/></svg>';

beforeEach(() => {
  for (const f of Object.values(lib)) f.mockReset();
  lib.readVisualDocument.mockReturnValue({ doc: true });
  lib.getVisual.mockReturnValue({ id: "ingest-flow", title: "Ingest flow", question: "Q?" });
  lib.renderLiniPresentation.mockResolvedValue({ ok: true, svg: SVG });
});

describe("the parser keeps the fence language", () => {
  it("reads it lower-cased, with nothing after the first word", () => {
    const [a, b, c] =
      parseMarkdown("```UMF-Visual\nx\n```\n\n```ts title=a\ny\n```\n\n```\nz\n```") ?? [];
    expect([a, b, c].map((n) => (n?.t === "code" ? n.lang : null))).toEqual([
      "umf-visual",
      "ts",
      "",
    ]);
  });
});

describe("a umf-visual block", () => {
  it("is a diagram, named from the visual's title, with its source behind a disclosure", async () => {
    const { container } = render(<MarkdownText text={md()} />);
    const img = await screen.findByRole("img", { name: "Diagram: Ingest flow" });
    await waitFor(() => expect(img.querySelector("svg[data-test=drawn]")).not.toBeNull());
    expect(img.querySelector("script")).toBeNull();
    expect(img.querySelector("[onclick]")).toBeNull();
    const details = container.querySelector("details");
    expect(details?.open).toBe(false);
    expect(details?.querySelector("summary")?.textContent).toBe("Diagram source");
    expect(details?.querySelector("pre.gb-md-code code")?.textContent).toBe(SRC);
    expect(container.querySelector("[data-diagram]")?.getAttribute("data-diagram")).toBe("ready");
  });

  it("reads JSON when the source starts with a brace, YAML otherwise, and serves the runtime beside the page", async () => {
    const { unmount } = render(<MarkdownText text={md()} />);
    await screen.findByRole("img");
    unmount();
    render(<MarkdownText text={md('{"umf":"0.10.0"}')} />);
    await waitFor(() => expect(lib.renderLiniPresentation).toHaveBeenCalledTimes(2));
    expect(lib.readVisualDocument.mock.calls.map((c) => c[1])).toEqual(["yaml", "json"]);
    expect(lib.renderLiniPresentation.mock.calls[0]?.[1].runtimeBaseUrl).toMatch(/lini-runtime\/$/);
  });

  it("is the plain code block while it loads, and when the visual is invalid", async () => {
    lib.readVisualDocument.mockImplementation(() => {
      throw new Error("VISUAL_FORM");
    });
    const { container } = render(<MarkdownText text={md()} />);
    expect(container.querySelector("pre.gb-md-code code")?.textContent).toBe(SRC);
    await waitFor(() => expect(lib.readVisualDocument).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("details")).toBeNull();
    expect(container.querySelector("[data-diagram]")?.getAttribute("data-diagram")).toBe("source");
    expect(lib.renderLiniPresentation).not.toHaveBeenCalled();
  });

  it("is the code block when the renderer refuses, fails to load its runtime, or returns bad SVG", async () => {
    for (const result of [
      () => Promise.resolve({ ok: false, diagnostics: [] }),
      () => Promise.reject(new Error("Pinned Lini asset failed SHA-256 verification.")),
      () => Promise.resolve({ ok: true, svg: "<svg><br></svg>" }),
    ]) {
      lib.renderLiniPresentation.mockReset();
      lib.renderLiniPresentation.mockImplementation(result);
      const { container, unmount } = render(<MarkdownText text={md()} />);
      await waitFor(() => expect(lib.renderLiniPresentation).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 0));
      expect(screen.queryByRole("img")).toBeNull();
      expect(container.querySelector("pre.gb-md-code")).not.toBeNull();
      unmount();
    }
  });

  it("leaves other languages, mermaid included, and unlabelled fences as code blocks", () => {
    const { container } = render(
      <MarkdownText
        text={"```python\nprint(1)\n```\n\n```mermaid\nflowchart LR\n```\n\n```\nplain\n```"}
      />,
    );
    expect(container.querySelectorAll("pre.gb-md-code").length).toBe(3);
    expect(lib.readVisualDocument).not.toHaveBeenCalled();
  });
});
