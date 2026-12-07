// SPDX-License-Identifier: MIT OR Apache-2.0
// A fenced `umf-visual` block of the `markdown` format drawn as a diagram (CONTRACT-010 A, ADR-032). The block
// holds one UMF document that carries a `umf.visual` extension (JSON or YAML), the vocabulary `umf-visual`
// owns. The library reads and validates it, compiles it to Lini, and draws it with its integrity-pinned Lini
// WASM runtime, loaded on first use from the host's own files (`lini-runtime/` beside the page: no CDN, no
// network beyond the host). The SVG is parsed as XML and placed as a node, never set as a markup string.
// Until the diagram is drawn, and whenever it cannot be (the source is not a valid visual, the runtime is not
// served, the browser lacks WebAssembly or Web Crypto), the block is the plain code block. The source stays
// reachable under a "Diagram source" disclosure.
import { useEffect, useRef, useState } from "react";

type Rendered = { svg: string; label: string } | null;

/** The base URL of the Lini runtime files: `lini-runtime/` beside the page that hosts the Browser. */
export const LINI_RUNTIME_PATH = "lini-runtime/";

/** The drawing and accessible name of one `umf-visual` block, or null when it cannot be drawn. */
export async function drawVisual(source: string): Promise<Rendered> {
  const [{ readVisualDocument, getVisual }, { renderLiniPresentation }] = await Promise.all([
    import("@documentdrivendx/umf-visual"),
    import("@documentdrivendx/umf-visual/renderers/lini"),
  ]);
  const doc = readVisualDocument(source, source.trimStart().startsWith("{") ? "json" : "yaml");
  const visual = getVisual(doc);
  const out = await renderLiniPresentation(doc, {
    runtimeBaseUrl: new URL(LINI_RUNTIME_PATH, document.baseURI).href,
  });
  if (!out.ok) return null;
  return { svg: out.svg, label: `Diagram: ${visual.title ?? visual.question ?? visual.id}` };
}

/** An SVG text as a node, or null when it is not well-formed SVG. Scripts and event handlers are dropped too. */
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

export function VisualBlock({ source }: { source: string }) {
  const view = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState<{ node: Element; label: string } | null>(null);

  useEffect(() => {
    let live = true;
    drawVisual(source)
      .then((r) => {
        const node = r && svgNode(r.svg);
        if (live) setDrawn(r && node ? { node, label: r.label } : null);
      })
      .catch(() => {
        if (live) setDrawn(null);
      });
    return () => {
      live = false;
    };
  }, [source]);

  // The drawing is placed as a node, never as a markup string.
  useEffect(() => {
    if (drawn) view.current?.replaceChildren(document.importNode(drawn.node, true));
  }, [drawn]);

  const code = (
    <pre className="gb-md-code">
      <code>{source}</code>
    </pre>
  );
  return (
    <div className="gb-md-diagram" data-diagram={drawn ? "ready" : "source"}>
      {drawn ? (
        <>
          {/* biome-ignore lint/a11y/useSemanticElements: an SVG drawing is an image; `img` names it as one */}
          <div ref={view} className="gb-md-diagram-view" role="img" aria-label={drawn.label} />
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
