import { CATEGORIES } from '../lib/detectors/types.js';
import { parseCustomWords } from '../lib/detectors/personal.js';
import { parsePresets, removePreset, upsertPreset } from '../lib/presets.js';
import { plural } from '../lib/format.js';
import { $, el, icon } from '../app/dom.js';
import { readItem, storageAvailable, writeItem } from '../app/storage.js';
import { review, state } from '../app/state.js';

/**
 * The Rules dialog: words to always hide, which categories are covered by default, whether
 * Hindi is read, and saved rule sets (presets) kept in localStorage.
 *
 * The rules last applied are also saved, so a returning visitor starts with their words.
 */

const PRESETS_KEY = 'shushot:presets';
const CURRENT_KEY = 'shushot:rules';

export function loadPresets() {
  return parsePresets(readItem(PRESETS_KEY));
}

/** The rules applied last time, or null on a first visit. */
export function loadCurrentRules() {
  const [rules] = parsePresets(`[${readItem(CURRENT_KEY) ?? ''}]`);
  return rules ?? null;
}

export function saveCurrentRules(rules) {
  writeItem(CURRENT_KEY, JSON.stringify({ name: 'current', ...rules }));
}

export function createRules({ onApply, toast }) {
  const dialog = $('#rules-dialog');
  const words = $('#words-input');
  const hindi = $('#hindi-input');
  const categoryBox = $('#rules-categories');
  const list = $('#presets-list');
  const nameInput = $('#preset-name');
  const saveButton = $('#preset-save');
  const canStore = storageAvailable();
  let presets = loadPresets();

  if (!canStore) {
    $('#presets-note').textContent = 'Saving is unavailable: this browser blocks site storage.';
    nameInput.disabled = true;
    saveButton.disabled = true;
  }

  const categoryInputs = CATEGORIES.filter((c) => c.id !== 'manual').map((category) => {
    const input = el('input', { type: 'checkbox', class: 'check', value: category.id });
    categoryBox.append(
      el(
        'label',
        { class: 'option' },
        input,
        el('span', {}, el('span', { class: 'option__title', text: category.label })),
      ),
    );
    return input;
  });

  function formRules() {
    const categories = Object.fromEntries(categoryInputs.map((input) => [input.value, input.checked]));
    return { words: words.value, hindi: hindi.checked, categories, style: review().style };
  }

  function fill(rules) {
    words.value = rules.words ?? '';
    hindi.checked = rules.hindi !== false;
    for (const input of categoryInputs) input.checked = rules.categories?.[input.value] !== false;
  }

  function renderPresets() {
    list.replaceChildren(
      ...presets.map((preset) =>
        el(
          'li',
          { class: 'preset' },
          el('span', { class: 'preset__name', text: preset.name }),
          el('span', {
            class: 'preset__meta',
            text: plural(parseCustomWords(preset.words).length, 'word'),
          }),
          el('button', {
            type: 'button',
            class: 'button button--outline button--small',
            text: 'Use',
            'aria-label': `Use the rules called ${preset.name}`,
            on: {
              click: () => {
                fill(preset);
                toast(`Loaded "${preset.name}". Apply to use it.`);
                $('#rules-apply').focus();
              },
            },
          }),
          el(
            'button',
            {
              type: 'button',
              class: 'icon-button icon-button--small',
              'aria-label': `Delete the rules called ${preset.name}`,
              on: {
                click: () => {
                  presets = removePreset(presets, preset.name);
                  writeItem(PRESETS_KEY, JSON.stringify(presets));
                  renderPresets();
                  nameInput.focus();
                },
              },
            },
            icon('trash'),
          ),
        ),
      ),
    );
  }

  saveButton.addEventListener('click', () => {
    const name = nameInput.value.trim();
    if (!name) {
      nameInput.focus();
      toast('Give these rules a name first.');
      return;
    }
    presets = upsertPreset(presets, { name, ...formRules() });
    if (!writeItem(PRESETS_KEY, JSON.stringify(presets))) {
      toast('Could not save: this browser blocks site storage.');
      return;
    }
    nameInput.value = '';
    renderPresets();
    toast(`Saved "${name}".`);
  });
  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      saveButton.click();
    }
  });

  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'apply') onApply(formRules());
  });

  return {
    open() {
      fill({ words: state.words, hindi: state.hindi, categories: review().categories });
      renderPresets();
      dialog.returnValue = '';
      dialog.showModal();
      words.focus();
    },
  };
}
