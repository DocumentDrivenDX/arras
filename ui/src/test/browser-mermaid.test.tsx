// SPDX-License-Identifier: MIT OR Apache-2.0
// Fenced `mermaid` blocks of the `markdown` format are drawn as diagrams (ADR-032): the fence language is kept,
// Mermaid runs strict, the diagram is named and its source stays reachable, and a diagram that cannot be drawn is
// the code block it was. Mermaid itself needs a real layout engine, so it is stood in for here; the built host is
// checked in e2e-static.
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mermaid = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn(),
}));
vi.mock("mermaid", () => ({ default: mermaid }));

import { MarkdownText } from "../browser/MarkdownText";
import { diagramId, diagramLabel } from "../browser/MermaidBlock";
import { parseMarkdown } from "../browser/markdown";

const SRC = "%% id: ingest-flow\nflowchart LR\n  A --> B";
const md = (src = SRC) => `Before\n\n\`\`\`mermaid\n${src}\n\`\`\`\n\nAfter`;

beforeEach(() => {
  mermaid.initialize.mockReset();
  mermaid.render.mockReset();
  mermaid.render.mockResolvedValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" data-test="drawn"><script>x()</script><g onclick="x()"/></svg>',
  });
});

describe("the parser keeps the fence language", () => {
  it("reads it lower-cased, with nothing after the first word", () => {
    const [a, b, c] =
      parseMarkdown("```Mermaid\nx\n```\n\n```ts title=a\ny\n```\n\n```\nz\n```") ?? [];
    expect([a, b, c].map((n) => (n?.t === "code" ? n.lang : null))).toEqual(["mermaid", "ts", ""]);
  });
});

describe("a mermaid block", () => {
  it("is a diagram, named from its %% id line, with its source behind a disclosure", async () => {
    const { container } = render(<MarkdownText text={md()} />);
    const img = await screen.findByRole("img", { name: "Diagram: ingest flow" });
    await waitFor(() => expect(img.querySelector("svg[data-test=drawn]")).not.toBeNull());
    expect(img.querySelector("script")).toBeNull();
    expect(img.querySelector("[onclick]")).toBeNull();
    const details = container.querySelector("details");
    expect(details?.open).toBe(false);
    expect(details?.querySelector("summary")?.textContent).toBe("Diagram source");
    expect(details?.querySelector("pre.gb-md-code code")?.textContent).toBe(SRC);
    expect(container.querySelector("[data-diagram]")?.getAttribute("data-diagram")).toBe("ready");
  });

  it("runs Mermaid strict, with the host's tokens, and gives each block its own id", async () => {
    render(<MarkdownText text={`${md()}\n\n${md("flowchart TD\n  X --> Y")}`} />);
    await waitFor(() => expect(mermaid.render).toHaveBeenCalledTimes(2));
    const cfg = mermaid.initialize.mock.calls[0]?.[0];
    expect(cfg).toMatchObject({ securityLevel: "strict", startOnLoad: false, theme: "base" });
    expect(mermaid.render.mock.calls[0]?.[0]).not.toBe(mermaid.render.mock.calls[1]?.[0]);
  });

  it("follows a dark colour scheme", async () => {
    const { container } = render(
      <div style={{ colorScheme: "dark" }}>
        <MarkdownText text={md()} />
      </div>,
    );
    await screen.findByRole("img");
    expect(mermaid.initialize.mock.calls[0]?.[0].themeVariables.darkMode).toBe(
      getComputedStyle(container.firstElementChild as Element).colorScheme === "dark",
    );
  });

  it("is the plain code block while it loads, and when Mermaid rejects the source", async () => {
    mermaid.render.mockRejectedValue(new Error("Parse error on line 2"));
    const { container } = render(<MarkdownText text={md("flowchart LR\n  A -->")} />);
    expect(container.querySelector("pre.gb-md-code code")?.textContent).toBe(
      "flowchart LR\n  A -->",
    );
    await waitFor(() => expect(mermaid.render).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("details")).toBeNull();
    expect(container.querySelector("[data-diagram]")?.getAttribute("data-diagram")).toBe("source");
    expect(container.querySelector("pre.gb-md-code code")?.textContent).toBe(
      "flowchart LR\n  A -->",
    );
  });

  it("leaves other languages and unlabelled fences as code blocks", () => {
    const { container } = render(
      <MarkdownText text={"```python\nprint(1)\n```\n\n```\nplain\n```"} />,
    );
    expect(container.querySelectorAll("pre.gb-md-code").length).toBe(2);
    expect(mermaid.render).not.toHaveBeenCalled();
  });

  it("is the code block when Mermaid's output is not well-formed SVG", async () => {
    mermaid.render.mockResolvedValue({ svg: "<svg><br></svg>" });
    const { container } = render(<MarkdownText text={md()} />);
    await waitFor(() => expect(mermaid.render).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("pre.gb-md-code")).not.toBeNull();
  });

  it("names an unlabelled diagram 'Diagram'", () => {
    expect(diagramId("flowchart LR\n A-->B")).toBeNull();
    expect(diagramLabel("flowchart LR\n A-->B")).toBe("Diagram");
    expect(diagramLabel("%% id: tenant-model\nerDiagram")).toBe("Diagram: tenant model");
  });
});
