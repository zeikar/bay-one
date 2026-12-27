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

/** Without keys or a pointer that hovers. */
export const byFinger = (): boolean => matchMedia('(hover: none)').matches;

/** A window over the bay, which a click beside it closes. */
export function modal(className: string, label: string): HTMLDialogElement {
  const root = el('dialog', { className: `modal ${className}` });
  root.setAttribute('aria-label', label);
  // Outside of here the same keys turn parts, take them off and raise the power. So they mustn't get there either when nothing in here has the focus.
  root.addEventListener('keydown', (e) => e.stopPropagation());
  addEventListener('keydown', (e) => root.open && !root.contains(e.target as Node) && e.stopImmediatePropagation(), true);
  // Only a click that begins and ends beside it, or picking out some words with the mouse could close it.
  let beside = false;
  root.addEventListener('pointerdown', (e) => {
    const { left, right, top, bottom } = root.getBoundingClientRect();
    beside = e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom;
  });
  root.addEventListener('click', (e) => beside && e.target === root && root.close());
  return root;
}

/** A press that moves further than this looks around, or drags a part off the shelf. */
const DRAG_PIXELS = 6;
type Point = { x: number; y: number };
export const isTap = (from: Point, to: Point): boolean => Math.hypot(to.x - from.x, to.y - from.y) < DRAG_PIXELS;
