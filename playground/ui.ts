/** Tiny DOM helpers shared by the scenarios. No framework on purpose. */
import type { CandidateResult } from "../src/index.ts";

type Child = Node | string | number | null | undefined | false;
type Props = Record<string, any> & { class?: string; style?: string };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === "class") el.className = value;
    else if (key === "html") el.innerHTML = value;
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  append(el, children);
  return el;
}

export function append(el: Element, children: Child[]): void {
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(typeof c === "number" ? String(c) : c);
}

export const fmt = (n: number, digits = 2) => (Number.isFinite(n) ? n.toFixed(digits) : "∞");

interface SliderOptions {
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  format?: (v: number) => string;
  onInput: (v: number) => void;
}

/** A labelled range input. Returns the wrapper; call `.set(v)` to change it from code. */
export function slider(o: SliderOptions): HTMLLabelElement & { set(v: number): void } {
  const format = o.format ?? ((v) => String(v));
  const out = h("output", {}, format(o.value));
  const input = h("input", { type: "range", min: o.min, max: o.max, step: o.step ?? 1, value: o.value });
  input.addEventListener("input", () => {
    const v = Number(input.value);
    out.textContent = format(v);
    o.onInput(v);
  });
  const el = h("label", { class: "control" }, h("span", { class: "control-label" }, o.label, out), input) as HTMLLabelElement & { set(v: number): void };
  el.set = (v) => {
    input.value = String(v);
    out.textContent = format(v);
  };
  return el;
}

export function checkbox(label: string, checked: boolean, onChange: (v: boolean) => void): HTMLLabelElement {
  const input = h("input", { type: "checkbox", checked });
  input.addEventListener("change", () => onChange(input.checked));
  return h("label", { class: "check" }, input, label);
}

export function select<T extends string>(label: string, options: readonly T[], value: T, onChange: (v: T) => void): HTMLLabelElement {
  const el = h("select", {}, ...options.map((o) => h("option", { value: o, selected: o === value }, o)));
  el.addEventListener("change", () => onChange(el.value as T));
  return h("label", { class: "control" }, h("span", { class: "control-label" }, label), el);
}

export function button(label: string, onClick: () => void, cls = ""): HTMLButtonElement {
  return h("button", { class: `btn ${cls}`, type: "button", onClick }, label);
}

/** A horizontal 0–1 bar. */
export function bar(value: number, cls = ""): HTMLElement {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return h("span", { class: `bar ${cls}` }, h("span", { class: "bar-fill", style: `width:${pct}%` }));
}

interface BreakdownOptions {
  /** Label for a row; defaults to the appraisal id plus target name. */
  label?: (r: CandidateResult) => string;
  /** Highlight this row as the winner. */
  isWinner?: (r: CandidateResult) => boolean;
  /** Show the priority tier column. */
  showPriority?: boolean;
}

/**
 * Renders `reasoner.evaluate()` output: one row per candidate with its final score
 * and a chip per consideration. This is the single most useful debugging view.
 */
export function breakdown(results: CandidateResult[], o: BreakdownOptions = {}): HTMLElement {
  const label = o.label ?? ((r) => r.appraisalId + (r.target && (r.target as any).name ? ` → ${(r.target as any).name}` : ""));
  const max = Math.max(1, ...results.map((r) => r.score));
  return h(
    "div",
    { class: "breakdown" },
    ...results.map((r) => {
      const notes: string[] = [];
      if (r.weight !== 1) notes.push(`× weight ${fmt(r.weight)}`);
      if (r.inertia !== 1) notes.push(`× inertia ${fmt(r.inertia)}`);
      if (r.onCooldown) notes.push("on cooldown");
      return h(
        "div",
        { class: `bd-row${o.isWinner?.(r) ? " winner" : ""}${r.score === 0 ? " zero" : ""}` },
        h(
          "div",
          { class: "bd-head" },
          o.showPriority ? h("span", { class: "tier", title: "priority tier" }, `P${r.priority}`) : null,
          h("span", { class: "bd-label" }, label(r)),
          h("span", { class: "bd-bar" }, bar(r.score / max, o.isWinner?.(r) ? "accent" : "")),
          h("span", { class: "bd-score" }, fmt(r.score)),
        ),
        h(
          "div",
          { class: "bd-detail" },
          ...r.considerations.map((c) =>
            h(
              "span",
              { class: `chip${c.score === 0 ? " veto" : ""}`, title: `raw ${fmt(c.raw)} → curve → ${fmt(c.score)}, weight ${c.weight}` },
              `${c.name ?? "?"} `,
              h("b", {}, fmt(c.score)),
              c.weight !== 1 ? h("small", {}, ` w${c.weight}`) : null,
            ),
          ),
          r.considerations.length ? h("span", { class: "muted" }, `→ ${fmt(r.combined)}`) : h("span", { class: "muted" }, "no considerations → 1"),
          notes.length ? h("span", { class: "muted" }, notes.join("  ")) : null,
        ),
      );
    }),
  );
}

const KEYWORDS = /\b(import|from|export|const|let|return|interface|type|function|new|if|else|true|false|null|undefined|as)\b/;

/** Minimal TypeScript/JSON highlighting for code samples. */
export function code(source: string, title?: string): HTMLElement {
  const pre = h("pre", { class: "code" });
  const pattern = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_]\w*\b)/g;
  let html = "";
  let last = 0;
  for (const m of source.matchAll(pattern)) {
    html += escape(source.slice(last, m.index));
    const [text, comment, str, num, word] = m;
    if (comment) html += `<span class="tk-c">${escape(text)}</span>`;
    else if (str) html += `<span class="tk-s">${escape(text)}</span>`;
    else if (num) html += `<span class="tk-n">${text}</span>`;
    else if (word && KEYWORDS.test(word)) html += `<span class="tk-k">${text}</span>`;
    else html += escape(text);
    last = m.index! + text.length;
  }
  pre.innerHTML = html + escape(source.slice(last));
  return title ? h("figure", { class: "code-figure" }, h("figcaption", {}, title), pre) : pre;
}

function escape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Show a scenario's real source as if it were imported from the published package. */
export function asPackage(source: string): string {
  return source.replace(/from "(\.\.\/)+src\/index\.ts"/g, 'from "utilitai"').trim();
}

/** Sets up a canvas sized for the device pixel ratio. Returns the 2D context in CSS pixels. */
export function canvas(width: number, height: number): { el: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const el = h("canvas", { class: "stage", style: `aspect-ratio:${width}/${height}` });
  const ratio = window.devicePixelRatio || 1;
  el.width = width * ratio;
  el.height = height * ratio;
  const ctx = el.getContext("2d")!;
  ctx.scale(ratio, ratio);
  return { el, ctx };
}

/** Converts a pointer event to canvas coordinates (the canvas may be scaled by CSS). */
export function pointer(el: HTMLCanvasElement, e: MouseEvent, width: number): { x: number; y: number } {
  const rect = el.getBoundingClientRect();
  const scale = width / rect.width;
  return { x: (e.clientX - rect.left) * scale, y: (e.clientY - rect.top) * scale };
}

/** Reads a CSS custom property, so canvases follow the light/dark theme. */
export const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export interface Scenario {
  id: string;
  title: string;
  /** One line shown in the sidebar. */
  summary: string;
  /** Render into `root`. Return a cleanup function (stop timers, etc.). */
  mount(root: HTMLElement): (() => void) | void;
}
