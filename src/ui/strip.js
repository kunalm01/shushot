import { plural } from '../lib/format.js';
import { $, el, replaceChildrenKeepingFocus } from '../app/dom.js';
import { findingsOf, state } from '../app/state.js';

/**
 * The row of screenshot tabs above the workspace. Each tab shows a thumbnail, the file
 * name and either a progress ring or how many things were found. Arrow keys move between
 * tabs, as in any tab list.
 */

const RING = 2 * Math.PI * 10;
const SVG = 'http://www.w3.org/2000/svg';

function ring(progress) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 26 26');
  svg.setAttribute('aria-hidden', 'true');
  for (const cls of ['track', 'value']) {
    const circle = document.createElementNS(SVG, 'circle');
    circle.setAttribute('cx', '13');
    circle.setAttribute('cy', '13');
    circle.setAttribute('r', '10');
    circle.setAttribute('class', cls);
    if (cls === 'value') {
      circle.setAttribute('stroke-dasharray', String(RING));
      circle.setAttribute('stroke-dashoffset', String(RING * (1 - progress)));
    }
    svg.append(circle);
  }
  return el('span', { class: 'thumb__ring' }, svg);
}

function meta(image) {
  if (image.status === 'error') return 'Could not read';
  if (image.status !== 'ready') return `${Math.round((image.progress ?? 0) * 100)}%`;
  const count = findingsOf(image).length;
  return count ? plural(count, 'finding') : 'Nothing found';
}

export function createStrip({ onSelect }) {
  const list = $('#strip');

  list.addEventListener('keydown', (event) => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const index = tabs.indexOf(document.activeElement);
    if (index < 0) return;
    const moves = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 };
    if (!(event.key in moves)) return;
    event.preventDefault();
    const next = tabs[(moves[event.key] + tabs.length) % tabs.length];
    onSelect(next.dataset.id);
    next.focus();
  });

  return {
    render() {
      const tabs = state.images.map((image) => {
        const selected = image.id === state.activeId;
        const busy = image.status !== 'ready' && image.status !== 'error';
        return el(
          'button',
          {
            type: 'button',
            role: 'tab',
            class: 'thumb',
            'aria-selected': String(selected),
            tabindex: selected ? '0' : '-1',
            dataset: { id: image.id, key: `tab:${image.id}` },
            title: image.name,
            on: { click: () => onSelect(image.id) },
          },
          el(
            'span',
            { class: 'thumb__img' },
            image.status === 'error' && !image.bitmap
              ? null
              : el('img', { src: image.thumb, alt: '', draggable: 'false' }),
            busy ? ring(image.progress ?? 0) : null,
          ),
          el(
            'span',
            { class: 'thumb__text' },
            el('span', { class: 'thumb__name', text: image.name }),
            el('span', {
              class: `thumb__meta${image.status === 'error' ? ' is-error' : ''}`,
              text: meta(image),
            }),
          ),
        );
      });
      replaceChildrenKeepingFocus(list, tabs);
      list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    },
  };
}
