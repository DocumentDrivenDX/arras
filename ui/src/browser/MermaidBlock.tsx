// SPDX-License-Identifier: MIT OR Apache-2.0
// A fenced `mermaid` block of the `markdown` format drawn as a diagram (CONTRACT-010 A, ADR-032). Mermaid is a
// pinned dependency loaded on first use (a separate chunk, so a page with no diagram never fetches it, and a
// static host serves it from its own files: no CDN, no network beyond the host). It runs with
// `securityLevel: "strict"` (Mermaid sanitises its output and allows no click handlers); the SVG is parsed as XML and placed as a node, never set as a markup string. Until the
// diagram is drawn, and whenever it cannot be (the source does not parse, the chunk does not load), the block is
// today's code block. The source stays reachable under a "Diagram source" disclosure.
import { useEffect, useId, useRef, useState } from "react";

type Mermaid = typeof import("mermaid").default;

let loaded: Promise<Mermaid> | null = null;
/** Mermaid, loaded once. A failed load is not kept, so a later block may try again. */
function loadMermaid(): Promise<Mermaid> {
  loaded ??= import("mermaid").then((m) => m.default);
  loaded.catch(() => {
    loaded = null;
  });
  return loaded;
}

/** The `%% id: <kebab-id>` line of a diagram's source, or null. */
export function diagramId(source: string): string | null {
  const m = /^\s*%%\s*id:\s*([A-Za-z0-9_.-]+)\s*$/m.exec(source);
  return m ? (m[1] as string) : null;
}

/** The accessible name of a diagram: its `%% id:` words, else its first line of text, else "Diagram". */
export function diagramLabel(source: string): string {
  const id = diagramId(source);
  if (id) return `Diagram: ${id.replaceAll(/[-_.]+/g, " ")}`;
  return "Diagram";
}

const PROPS = {
  background: "--surface",
  primaryColor: "--surface-2",
  primaryBorderColor: "--line-strong",
  lineColor: "--fg-muted",
  textColor: "--fg",
  primaryTextColor: "--fg",
  secondaryColor: "--surface-2",
  tertiaryColor: "--surface",
  clusterBkg: "--surface",
  clusterBorder: "--line",
  edgeLabelBackground: "--surface",
  noteBkgColor: "--surface-2",
  noteTextColor: "--fg",
} as const;

/** Mermaid theme variables read from the element's own computed tokens, so a host's light, dark or custom colours apply. */
function themeOf(el: Element): { dark: boolean; vars: Record<string, string> } {
  const cs = getComputedStyle(el);
  const vars: Record<string, string> = { fontFamily: cs.fontFamily || "sans-serif" };
  for (const [key, token] of Object.entries(PROPS)) {
    const v = cs.getPropertyValue(token).trim();
    if (v && !v.startsWith("color-mix")) vars[key] = v;
  }
  return { dark: cs.colorScheme.split(/\s+/)[0] === "dark", vars };
}

/** Mermaid's SVG as a node, or null when it is not well-formed SVG. Scripts and event handlers are dropped as well. */
export function svgNode(text: string): Element | null {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = doc.documentElement;
  if (root.localName !== "svg" || doc.getElementsByTagName("parsererror").length) return null;
  for (const el of [...root.querySelectorAll("*")]) {
    if (el.localName === "script") el.remove();
    else for (const a of [...el.attributes]) if (/^on/i.test(a.name)) el.removeAttribute(a.name);
  }
  return root;
}

export function MermaidBlock({ source }: { source: string }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const uid = `gb-mmd-${useId().replaceAll(/[^A-Za-z0-9]/g, "")}`;
  const [svg, setSvg] = useState<Element | null>(null);
  const [scheme, setScheme] = useState(0);

  // A change of the system colour scheme redraws the diagram in the new one.
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq?.addEventListener) return;
    const bump = () => setScheme((n) => n + 1);
    mq.addEventListener("change", bump);
    return () => mq.removeEventListener("change", bump);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `scheme` is a redraw trigger, not a value read
  useEffect(() => {
    let live = true;
    const el = host.current;
    if (!el) return;
    const { dark, vars } = themeOf(el);
    loadMermaid()
      .then(async (mermaid) => {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          suppressErrorRendering: true,
          theme: "base",
          themeVariables: { darkMode: dark, ...vars },
        });
        const out = await mermaid.render(uid, source);
        if (live) setSvg(svgNode(out.svg));
      })
      .catch(() => {
        if (live) setSvg(null);
      })
      .finally(() => document.getElementById(`d${uid}`)?.remove());
    return () => {
      live = false;
    };
  }, [source, uid, scheme]);

  // The drawing is placed as a node, never as a markup string.
  useEffect(() => {
    if (svg) view.current?.replaceChildren(document.importNode(svg, true));
  }, [svg]);

  const code = (
    <pre className="gb-md-code">
      <code>{source}</code>
    </pre>
  );
  return (
    <div ref={host} className="gb-md-diagram" data-diagram={svg ? "ready" : "source"}>
      {svg ? (
        <>
          {/* biome-ignore lint/a11y/useSemanticElements: an SVG drawing is an image; `img` names it as one */}
          <div
            ref={view}
            className="gb-md-diagram-view"
            role="img"
            aria-label={diagramLabel(source)}
          />
          <details>
            <summary>Diagram source</summary>
            {code}
          </details>
        </>
      ) : (
        code
      )}
    </div>
  );
}
