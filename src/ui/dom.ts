type Child = Node | string;

/** Makes an element. Text goes in as text, never as HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

/** An SVG from our own markup. Never pass it anything a player typed. */
export function svg(width: number, height: number, markup: string): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">${markup}</svg>`;
  return t.content.firstElementChild as SVGSVGElement;
}

/** A press that moves further than this looks around, or drags a part off the shelf. */
const DRAG_PIXELS = 6;
type Point = { x: number; y: number };
export const isTap = (from: Point, to: Point): boolean => Math.hypot(to.x - from.x, to.y - from.y) < DRAG_PIXELS;
