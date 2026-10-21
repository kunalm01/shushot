import { CATEGORIES, KEEP_THRESHOLD } from '../lib/detectors/types.js';
import { midSentence, plural, snippet } from '../lib/format.js';
import { isBoxCovered, isCovered } from '../lib/review.js';
import { $, el, icon, replaceChildrenKeepingFocus } from '../app/dom.js';
import { canCopyImages } from '../app/exporter.js';
import { activeImage, boxesOf, findingsOf, review, state } from '../app/state.js';

/**
 * The review panel: a summary of the active screenshot, notes about its metadata, and the
 * findings grouped by category, each with a tick box. Category switches apply to every
 * screenshot in the batch. The foot holds the cover style and export controls.
 */

const BUSY = new Set(['queued', 'reading', 'checking']);

function coveredCount(image) {
  const current = review();
  return (
    findingsOf(image).filter((f) => isCovered(current, f)).length +
    boxesOf(image).filter((b) => isBoxCovered(current, b)).length
  );
}

function totalCount(image) {
  return findingsOf(image).length + boxesOf(image).length;
}

export function createPanel({ onToggle, onCategory, onAll, onRemoveBox, onHot, onFocusMark, onAddBox }) {
  const summary = $('#summary');
  const notes = $('#notes');
  const groups = $('#groups');

  function renderSummary(image) {
    const parts = [];
    if (!image) {
      summary.replaceChildren();
      return;
    }
    if (image.status === 'error') {
      parts.push(el('h2', { class: 'summary__title', text: "This image couldn't be read" }));
      parts.push(el('p', { class: 'summary__text', text: image.error }));
    } else if (BUSY.has(image.status)) {
      parts.push(el('h2', { class: 'summary__title', text: 'Looking for anything sensitive' }));
      parts.push(
        el('p', {
          class: 'summary__text',
          text: 'Text, faces and codes are being checked on this device. You can review as soon as it finishes.',
        }),
      );
    } else {
      const total = totalCount(image);
      const covered = coveredCount(image);
      const title =
        total === 0
          ? 'Nothing sensitive found'
          : covered === total
            ? `${plural(covered, 'thing')} will be covered`
            : `${covered} of ${total} will be covered`;
      parts.push(el('h2', { class: 'summary__title', text: title }));
      const ready = state.images.filter((i) => i.status === 'ready');
      const batch =
        state.images.length > 1
          ? `${plural(state.images.length, 'screenshot')}, ${ready.reduce((n, i) => n + coveredCount(i), 0)} covered in all. `
          : '';
      parts.push(
        el('p', {
          class: 'summary__text',
          text:
            total === 0
              ? `${batch}Drag on the image to cover anything else, or download it as it is.`
              : `${batch}Untick anything that is fine to show. Drag on the image to cover more.`,
        }),
      );
      if (findingsOf(image).length) {
        parts.push(
          el(
            'div',
            { class: 'summary__actions' },
            el('button', {
              type: 'button',
              class: 'button button--quiet button--small',
              text: 'Cover everything',
              dataset: { key: 'all-on' },
              on: { click: () => onAll(true) },
            }),
            el('button', {
              type: 'button',
              class: 'button button--quiet button--small',
              text: 'Uncover everything',
              dataset: { key: 'all-off' },
              on: { click: () => onAll(false) },
            }),
          ),
        );
      }
    }
    replaceChildrenKeepingFocus(summary, parts);
  }

  function renderNotes(image) {
    const items = [];
    if (image?.metadata?.items?.length && image.status !== 'error') {
      const labels = image.metadata.items.map((i) => midSentence(i.label));
      const gps = image.metadata.gps
        ? ` (${image.metadata.gps.lat.toFixed(4)}, ${image.metadata.gps.lon.toFixed(4)})`
        : '';
      items.push(
        el(
          'p',
          { class: 'note note--meta' },
          icon('check'),
          el(
            'span',
            {},
            el('strong', { text: 'Hidden data in this file: ' }),
            `${labels.join(', ')}${gps}. The export leaves all of it out.`,
          ),
        ),
      );
    }
    if (image?.status === 'ready' && image.doc && image.doc.words.length === 0) {
      items.push(
        el(
          'p',
          { class: 'note' },
          icon('alert'),
          el('span', {
            text: 'No text was found. If the image does have text, it may be too small or blurred to read, so check it by eye.',
          }),
        ),
      );
    }
    for (const warning of image?.warnings ?? []) {
      items.push(el('p', { class: 'note note--warn' }, icon('alert'), el('span', { text: warning })));
    }
    notes.replaceChildren(...items);
  }

  function findingItem(finding, index) {
    const covered = isCovered(review(), finding);
    const possible = finding.confidence < KEEP_THRESHOLD;
    const text = finding.text ? snippet(finding.text) : `${finding.label} ${index + 1}`;
    return el(
      'li',
      {},
      el(
        'label',
        {
          class: `item${covered ? '' : ' is-off'}`,
          dataset: { id: finding.id },
          on: {
            pointerenter: () => onHot(finding.id),
            pointerleave: () => onHot(null),
          },
        },
        el('input', {
          type: 'checkbox',
          class: 'check',
          checked: covered,
          dataset: { key: `item:${finding.id}` },
          'aria-describedby': `d-${finding.id}`,
          on: {
            change: (event) => onToggle(finding.id, event.target.checked),
            focus: () => onHot(finding.id),
            blur: () => onHot(null),
            keydown: (event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                onFocusMark(finding.id);
              }
            },
          },
        }),
        el(
          'span',
          { class: 'item__body' },
          el(
            'span',
            { class: 'item__type' },
            finding.label,
            possible ? el('span', { class: 'badge', text: 'Possible' }) : null,
          ),
          el('span', { class: 'item__text', text }),
          el('span', {
            class: 'item__detail',
            id: `d-${finding.id}`,
            text: finding.detail ?? '',
            hidden: !finding.detail,
          }),
        ),
      ),
    );
  }

  function boxItem(box, index) {
    const covered = isBoxCovered(review(), box);
    return el(
      'li',
      {},
      el(
        'label',
        {
          class: `item${covered ? '' : ' is-off'}`,
          dataset: { id: box.id },
          on: { pointerenter: () => onHot(box.id), pointerleave: () => onHot(null) },
        },
        el('input', {
          type: 'checkbox',
          class: 'check',
          checked: covered,
          dataset: { key: `item:${box.id}` },
          on: {
            change: (event) => onToggle(box.id, event.target.checked),
            focus: () => onHot(box.id),
            blur: () => onHot(null),
          },
        }),
        el(
          'span',
          { class: 'item__body' },
          el('span', { class: 'item__type', text: `Box ${index + 1}` }),
          el('span', { class: 'item__text', text: `${Math.round(box.w)} × ${Math.round(box.h)} px` }),
        ),
        el(
          'button',
          {
            type: 'button',
            class: 'icon-button icon-button--small item__remove',
            'aria-label': `Remove box ${index + 1}`,
            dataset: { key: `remove:${box.id}` },
            on: {
              click: (event) => {
                event.preventDefault();
                onRemoveBox(box.id);
              },
            },
          },
          icon('trash'),
        ),
      ),
    );
  }

  function group(category, items, total, covered) {
    const on = review().categories[category.id] !== false;
    const mixed = covered > 0 && covered < total;
    const switchInput = el('input', {
      type: 'checkbox',
      role: 'switch',
      checked: on,
      dataset: { key: `cat:${category.id}` },
      'aria-label': `Cover ${category.label.toLowerCase()} in every screenshot`,
      on: { change: (event) => onCategory(category.id, event.target.checked) },
    });
    switchInput.indeterminate = on && mixed;
    return el(
      'section',
      { class: `group${on ? '' : ' is-off'}`, 'aria-label': category.label },
      el(
        'div',
        { class: 'group__head' },
        el(
          'h3',
          { class: 'group__title' },
          el('span', { class: `dot dot--${category.id}` }),
          category.label,
          el('span', { class: 'group__count', text: `${covered}/${total}` }),
        ),
        category.id === 'manual'
          ? null
          : el(
              'label',
              { class: 'switch', title: 'Applies to every screenshot' },
              switchInput,
              el('span', { class: 'switch__track' }),
            ),
      ),
      el('ul', { class: 'group__items' }, items),
    );
  }

  function renderGroups(image) {
    if (!image || image.status === 'error') {
      groups.replaceChildren();
      return;
    }
    if (BUSY.has(image.status)) {
      groups.replaceChildren(
        el('div', { class: 'skeleton' }),
        el('div', { class: 'skeleton' }),
        el('div', { class: 'skeleton' }),
      );
      return;
    }
    const current = review();
    const findings = findingsOf(image);
    const boxes = boxesOf(image);
    const sections = [];
    for (const category of CATEGORIES) {
      if (category.id === 'manual') {
        if (!boxes.length) continue;
        const covered = boxes.filter((b) => isBoxCovered(current, b)).length;
        sections.push(group(category, boxes.map(boxItem), boxes.length, covered));
        continue;
      }
      const inCategory = findings.filter((f) => f.category === category.id);
      if (!inCategory.length) continue;
      const covered = inCategory.filter((f) => isCovered(current, f)).length;
      const ofType = new Map();
      const items = inCategory.map((f) => {
        const n = ofType.get(f.type) ?? 0;
        ofType.set(f.type, n + 1);
        return findingItem(f, n);
      });
      sections.push(group(category, items, inCategory.length, covered));
    }
    if (!sections.length) {
      sections.push(
        el(
          'div',
          { class: 'empty-findings' },
          el('strong', { text: 'Looks clean.' }),
          el('span', {
            text: 'No phone numbers, IDs, keys, faces or codes turned up. You know this image best: cover anything else by hand.',
          }),
          el('button', {
            type: 'button',
            class: 'button button--outline button--small',
            text: 'Add a box',
            dataset: { key: 'empty-add' },
            on: { click: onAddBox },
          }),
        ),
      );
    }
    replaceChildrenKeepingFocus(groups, sections);
  }

  function renderFoot() {
    const style = review().style;
    for (const button of document.querySelectorAll('#style-picker button')) {
      button.setAttribute('aria-pressed', String(button.dataset.style === style));
    }
    $('#style-note').hidden = !(style === 'blur' || style === 'pixelate');
    $('#format-select').value = state.format;

    const ready = state.images.filter((i) => i.status === 'ready');
    const waiting = state.images.filter((i) => BUSY.has(i.status)).length;
    const many = ready.length > 1;
    const download = $('#download-button');
    download.disabled = ready.length === 0 || waiting > 0;
    $('#download-label').textContent =
      waiting > 0
        ? `Waiting for ${plural(waiting, 'image')}`
        : many
          ? `Download all ${ready.length} (.zip)`
          : 'Download';
    $('#download-each-button').hidden = !many || waiting > 0;
    const image = activeImage();
    const copy = $('#copy-button');
    copy.disabled = !canCopyImages() || image?.status !== 'ready';
    copy.title = canCopyImages()
      ? 'Copy this image (C)'
      : 'This browser cannot copy images. Use Download instead.';

    const done = state.exported;
    $('#done').hidden = !done;
    if (done) {
      $('#done-title').textContent = done.title;
      $('#done-text').textContent = done.text;
    }
  }

  function setHot(id) {
    for (const node of groups.querySelectorAll('.item'))
      node.classList.toggle('is-hot', node.dataset.id === id);
  }

  return {
    render() {
      const image = activeImage();
      renderSummary(image);
      renderNotes(image);
      renderGroups(image);
      renderFoot();
    },
    setHot,
  };
}
