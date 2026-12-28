import { isBoxCovered, isCovered } from '../lib/review.js';
import { paintCovered } from '../app/cover.js';
import { $, el, icon, replaceChildrenKeepingFocus } from '../app/dom.js';
import { activeImage, boxesOf, coverRegions, findingsOf, review, state } from '../app/state.js';

/**
 * The screenshot in the middle of the workspace.
 *
 * In review mode it shows the original with a mark over every finding; clicking a mark
 * covers or uncovers it. Dragging on empty space draws a box to cover by hand, and drawn
 * boxes can be moved, resized and removed with the pointer or the keyboard. Preview mode
 * shows exactly what the export will contain.
 *
 * Marks are positioned in percentages of the image, so they follow the canvas as CSS scales
 * it to fit.
 */

const MIN_BOX = 6;

export function createViewer({ onToggle, onAddBox, onMoveBox, onRemoveBox, onHot }) {
  const viewer = $('#viewer');
  const frame = $('#frame');
  const canvas = $('#canvas');
  const marks = $('#marks');
  const scan = $('#scan');
  const ctx = canvas.getContext('2d');
  let paintedKey = '';
  let gesture = null;

  const pct = (value, total) => `${(value / total) * 100}%`;

  function place(node, rect, image) {
    node.style.left = pct(rect.x, image.width);
    node.style.top = pct(rect.y, image.height);
    node.style.width = pct(rect.w, image.width);
    node.style.height = pct(rect.h, image.height);
  }

  function toImagePoint(event, image) {
    const bounds = marks.getBoundingClientRect();
    return {
      x: Math.min(image.width, Math.max(0, ((event.clientX - bounds.left) / bounds.width) * image.width)),
      y: Math.min(image.height, Math.max(0, ((event.clientY - bounds.top) / bounds.height) * image.height)),
    };
  }

  function findingMark(finding, covered, image) {
    const what = finding.text || finding.detail || finding.label;
    return finding.boxes.map((rect, index) => {
      const node = el(
        'button',
        {
          type: 'button',
          class: `mark mark--${finding.category}${covered ? '' : ' is-off'}`,
          dataset: { id: finding.id, key: index === 0 ? `mark:${finding.id}` : undefined },
          'aria-pressed': String(covered),
          'aria-label': `${finding.label}: ${what}. ${covered ? 'Covered' : 'Not covered'}.`,
          tabindex: index === 0 ? '0' : '-1',
          'aria-hidden': index === 0 ? null : 'true',
          on: { click: () => onToggle(finding.id, !covered) },
        },
        index === 0 ? el('span', { class: 'mark__tag', text: finding.tag }) : null,
      );
      place(node, rect, image);
      return node;
    });
  }

  function boxMark(box, covered, number, image) {
    const node = el(
      'div',
      {
        class: `mark mark--manual${covered ? '' : ' is-off'}`,
        role: 'button',
        tabindex: '0',
        dataset: { id: box.id, key: `mark:${box.id}`, box: '' },
        'aria-label': `Your box ${number}, ${Math.round(box.w)} by ${Math.round(box.h)} pixels. Arrow keys move it, Shift with arrows resizes it, Delete removes it.`,
      },
      el('span', { class: 'mark__tag', text: `BOX ${number}` }),
      el('span', { class: 'mark__handle', dataset: { handle: '' }, 'aria-hidden': 'true' }),
      el(
        'button',
        {
          type: 'button',
          class: 'mark__remove',
          tabindex: '-1',
          'aria-label': `Remove box ${number}`,
          on: {
            click: (event) => {
              event.stopPropagation();
              onRemoveBox(box.id);
            },
          },
        },
        icon('close'),
      ),
    );
    place(node, box, image);
    return node;
  }

  function renderMarks(image) {
    if (!image || image.status !== 'ready' || state.view !== 'review') {
      marks.replaceChildren();
      return;
    }
    const current = review();
    const nodes = [];
    for (const finding of findingsOf(image))
      nodes.push(...findingMark(finding, isCovered(current, finding), image));
    boxesOf(image).forEach((box, i) => nodes.push(boxMark(box, isBoxCovered(current, box), i + 1, image)));
    replaceChildrenKeepingFocus(marks, nodes);
  }

  function paint(image) {
    const regions = state.view === 'preview' ? coverRegions(image) : [];
    const key = `${image.id}|${state.view}|${review().style}|${JSON.stringify(regions)}`;
    if (key === paintedKey) return;
    paintedKey = key;
    if (canvas.width !== image.width || canvas.height !== image.height) {
      canvas.width = image.width;
      canvas.height = image.height;
    }
    if (state.view === 'preview') paintCovered(ctx, image.bitmap, regions, review().style);
    else {
      ctx.clearRect(0, 0, image.width, image.height);
      ctx.drawImage(image.bitmap, 0, 0);
    }
    canvas.setAttribute(
      'aria-label',
      state.view === 'preview' ? `${image.name}, as it will be exported` : `${image.name}, original`,
    );
    canvas.setAttribute('role', 'img');
  }

  function renderScan(image) {
    const busy = image.status === 'queued' || image.status === 'reading' || image.status === 'checking';
    scan.hidden = !busy;
    if (!busy) return;
    const percent = Math.round((image.progress ?? 0) * 100);
    $('#scan-stage').textContent = image.stage === 'Reading text' ? `Reading text, ${percent}%` : image.stage;
    $('#scan-meter').style.width = `${percent}%`;
    $('#scan-note').textContent = image.note ?? '';
  }

  function render() {
    const image = activeImage();
    viewer.dataset.view = state.view;
    // A file that would not open has no pixels, so the previous screenshot must not stay up.
    frame.hidden = !image?.bitmap;
    if (!image?.bitmap) {
      marks.replaceChildren();
      scan.hidden = true;
      return;
    }
    paint(image);
    renderScan(image);
    if (!gesture) renderMarks(image);
  }

  function setHot(id) {
    for (const node of marks.querySelectorAll('.mark'))
      node.classList.toggle('is-hot', node.dataset.id === id);
  }

  // Pointer gestures: draw a new box on empty space, move a drawn box, or resize it.
  marks.addEventListener('pointerdown', (event) => {
    const image = activeImage();
    if (!image || event.button !== 0) return;
    const target = event.target;
    const boxNode = target.closest('[data-box]');
    if (target.closest('.mark__remove') || (target.closest('.mark') && !boxNode)) return;
    const start = toImagePoint(event, image);
    if (boxNode) {
      const box = boxesOf(image).find((b) => b.id === boxNode.dataset.id);
      if (!box) return;
      gesture = {
        kind: target.closest('[data-handle]') ? 'resize' : 'move',
        box,
        node: boxNode,
        start,
        rect: { ...box },
      };
    } else {
      const node = el('div', { class: 'draft' });
      marks.append(node);
      gesture = { kind: 'draw', node, start, rect: { ...start, w: 0, h: 0 } };
    }
    marks.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  marks.addEventListener('pointermove', (event) => {
    if (!gesture) return;
    const image = activeImage();
    const p = toImagePoint(event, image);
    const dx = p.x - gesture.start.x;
    const dy = p.y - gesture.start.y;
    const { box } = gesture;
    if (gesture.kind === 'draw') {
      gesture.rect = {
        x: Math.min(p.x, gesture.start.x),
        y: Math.min(p.y, gesture.start.y),
        w: Math.abs(dx),
        h: Math.abs(dy),
      };
    } else if (gesture.kind === 'move') {
      gesture.rect = {
        ...gesture.rect,
        x: Math.min(image.width - box.w, Math.max(0, box.x + dx)),
        y: Math.min(image.height - box.h, Math.max(0, box.y + dy)),
      };
    } else {
      gesture.rect = {
        ...gesture.rect,
        w: Math.min(image.width - box.x, Math.max(MIN_BOX, box.w + dx)),
        h: Math.min(image.height - box.y, Math.max(MIN_BOX, box.h + dy)),
      };
    }
    place(gesture.node, gesture.rect, image);
  });

  function endGesture() {
    if (!gesture) return;
    const { kind, rect, node, box } = gesture;
    gesture = null;
    const rounded = {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      w: Math.round(rect.w),
      h: Math.round(rect.h),
    };
    if (kind === 'draw') {
      node.remove();
      if (rounded.w >= MIN_BOX && rounded.h >= MIN_BOX) onAddBox(rounded);
    } else {
      onMoveBox(box.id, rounded);
    }
    render();
  }
  marks.addEventListener('pointerup', endGesture);
  marks.addEventListener('pointercancel', endGesture);

  // Keyboard control of drawn boxes.
  marks.addEventListener('keydown', (event) => {
    const node = event.target.closest('[data-box]');
    const image = activeImage();
    if (!node || !image) return;
    const box = boxesOf(image).find((b) => b.id === node.dataset.id);
    if (!box) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      onRemoveBox(box.id);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onToggle(box.id, !isBoxCovered(review(), box));
      return;
    }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const dir = arrows[event.key];
    if (!dir) return;
    event.preventDefault();
    const step = event.altKey ? 1 : Math.max(4, Math.round(Math.max(image.width, image.height) / 100));
    const [dx, dy] = [dir[0] * step, dir[1] * step];
    const next = event.shiftKey
      ? {
          w: Math.min(image.width - box.x, Math.max(MIN_BOX, box.w + dx)),
          h: Math.min(image.height - box.y, Math.max(MIN_BOX, box.h + dy)),
        }
      : {
          x: Math.min(image.width - box.w, Math.max(0, box.x + dx)),
          y: Math.min(image.height - box.h, Math.max(0, box.y + dy)),
        };
    onMoveBox(box.id, next);
  });

  marks.addEventListener('pointerover', (event) => onHot(event.target.closest('.mark')?.dataset.id ?? null));
  marks.addEventListener('pointerleave', () => onHot(null));
  marks.addEventListener('focusin', (event) => onHot(event.target.closest('.mark')?.dataset.id ?? null));
  marks.addEventListener('focusout', () => onHot(null));

  frame.addEventListener('dragstart', (event) => event.preventDefault());

  return {
    render,
    setHot,
    /** Focuses a mark by id, for keyboard users arriving from the list. */
    focusMark(id) {
      marks.querySelector(`[data-key="mark:${CSS.escape(id)}"]`)?.focus();
    },
    /** A box centred in the visible image, a quarter of its width, for keyboard users. */
    defaultBox(image) {
      const w = Math.round(image.width / 4);
      const h = Math.round(Math.max(24, image.height / 12));
      return { x: Math.round((image.width - w) / 2), y: Math.round((image.height - h) / 2), w, h };
    },
  };
}
