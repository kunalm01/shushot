/**
 * Small DOM helpers shared by the UI modules.
 */

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export const isMac = /Mac|iPhone|iPad|iPod/.test(
  navigator.userAgentData?.platform ?? navigator.platform ?? '',
);

/**
 * Creates an element. `props` may hold:
 *   class, text, html-free children, dataset ({ key: value }), style ({ prop: value }),
 *   on ({ event: handler }), and any other attribute (set when not null or false).
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'dataset') {
      for (const [name, data] of Object.entries(value)) if (data != null) node.dataset[name] = data;
    } else if (key === 'style') Object.assign(node.style, value);
    else if (key === 'on')
      for (const [event, handler] of Object.entries(value)) node.addEventListener(event, handler);
    else if (key in node && typeof value !== 'string') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const SVG = 'http://www.w3.org/2000/svg';

/** An inline icon that references a <symbol> in index.html. */
export function icon(name, className = 'icon') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

/**
 * Replaces a container's children and gives focus back to the element that had it, matched
 * by its data-key. Lists re-render on every change, and this keeps keyboard users where
 * they were.
 */
export function replaceChildrenKeepingFocus(container, children) {
  const active = document.activeElement;
  const key = container.contains(active) ? active?.dataset?.key : null;
  container.replaceChildren(...children);
  if (key) container.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

/** Shows "Cmd" or "Ctrl" in every <kbd data-mod>, to match the platform. */
export function labelModifierKeys() {
  for (const kbd of $$('kbd[data-mod]')) kbd.textContent = isMac ? '⌘' : 'Ctrl';
}

const TEXT_INPUTS = new Set(['text', 'search', 'email', 'url', 'tel', 'number', 'password']);

/**
 * True when a keyboard event comes from a field where keys type text, so shortcuts must not
 * fire. Checkboxes and buttons do not count.
 */
export function isTyping(event) {
  const target = event.target;
  if (!target?.closest) return false;
  if (target.closest('textarea, select, [contenteditable="true"]')) return true;
  return target.tagName === 'INPUT' && TEXT_INPUTS.has(target.type);
}
