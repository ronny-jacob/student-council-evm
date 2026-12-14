import { h } from './dom.js';
import { newDraft, draftProblems, draftToConfig, configToDraft, moveItem } from '../election-draft.js';
import { parseConfig, configId } from '../config.js';
import { shrinkPhoto } from '../photo.js';
import { ballotScreen, reviewScreen } from './booth-screens/ballot.js';

// "Create election": a form that builds the election file. The draft is saved on the device
// (key 'draft') after every change. Text inputs update the draft in place without re-rendering,
// so typing never loses focus; structural changes (add, remove, move, photo) re-render.
export async function mountCreate(root, store, { onLeave }) {
  let draft = (await store.get('draft')) ?? newDraft();
  const ui = { view: 'edit', confirm: null, message: '', saved: null, focus: null };
  let saving = Promise.resolve();

  const persist = () => {
    const copy = structuredClone(draft);
    saving = saving.then(() => store.put('draft', copy)).catch(() => {
      ui.message = 'Could not save the draft on this device. Download the file before closing the app.';
      refreshStatus();
    });
  };
  const changed = () => { persist(); refreshStatus(); };
  const rerender = () => { persist(); render(); };

  // Live parts of the edit screen, refreshed on every keystroke.
  const problemsBox = h('div', { class: 'card problems', testid: 'problems', role: 'status' });
  const messageBox = h('p', { class: 'notice', role: 'status', testid: 'create-message' });
  const previewBtn = h('button', { class: 'btn', type: 'button', testid: 'preview', onclick: startPreview }, 'Preview ballot');
  const saveBtn = h('button', { class: 'btn big primary', type: 'button', testid: 'save', onclick: save }, 'Save election file');

  function refreshStatus() {
    const problems = draftProblems(draft);
    problemsBox.replaceChildren(
      problems.length
        ? h('div', {}, h('strong', {}, 'Still to do before saving:'), h('ul', {}, problems.map((p) => h('li', {}, p))))
        : h('strong', { class: 'ok-text' }, 'Ready to save.'),
    );
    previewBtn.disabled = problems.length > 0;
    saveBtn.disabled = problems.length > 0;
    messageBox.textContent = ui.message;
  }

  const textInput = (value, attrs, onInput) =>
    h('input', { type: 'text', value, maxlength: 80, autocomplete: 'off', ...attrs, oninput: (e) => { onInput(e.target.value); changed(); } });

  function askConfirm(text, yesLabel, onYes) {
    ui.confirm = { text, yesLabel, onYes };
    render();
    window.scrollTo(0, 0);
  }

  function confirmCard() {
    const c = ui.confirm;
    if (!c) return null;
    return h('div', { class: 'card confirm', role: 'alertdialog', testid: 'create-confirm' },
      h('p', {}, h('strong', {}, c.text)),
      h('div', { class: 'row' },
        h('button', { class: 'btn danger', type: 'button', testid: 'confirm-yes', onclick: () => { ui.confirm = null; c.onYes(); } }, c.yesLabel),
        h('button', { class: 'btn', type: 'button', testid: 'confirm-no', onclick: () => { ui.confirm = null; render(); } }, 'Cancel')));
  }

  function candidateRow(post, i, c, j) {
    const photoInput = h('input', {
      type: 'file', accept: 'image/*', hidden: true, testid: `cand-photo-${i}-${j}`,
      onchange: async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          c.photo = await shrinkPhoto(file);
          ui.message = '';
        } catch (err) {
          ui.message = err.message;
        }
        rerender();
      },
    });
    const who = c.name.trim() || `candidate ${j + 1}`;
    return h('li', { class: 'cand' },
      photoInput,
      h('button', { class: `thumb-btn${c.photo ? '' : ' empty'}`, type: 'button', testid: `cand-photo-btn-${i}-${j}`,
        'aria-label': c.photo ? `Change photo of ${who}` : `Add photo of ${who}`, onclick: () => photoInput.click() },
        c.photo ? h('img', { src: c.photo, alt: '', class: 'thumb' }) : '+ Photo'),
      h('div', { class: 'cand-main' },
        textInput(c.name, { testid: `cand-name-${i}-${j}`, 'aria-label': `${post.title || `Post ${i + 1}`}: candidate ${j + 1} name`, placeholder: 'Name as it appears on the ballot' },
          (v) => { c.name = v; }),
        h('div', { class: 'tools' },
          h('button', { class: 'tool', type: 'button', testid: `cand-up-${i}-${j}`, 'aria-label': `Move ${who} up`, disabled: j === 0,
            onclick: () => { moveItem(post.candidates, j, -1); rerender(); } }, '↑'),
          h('button', { class: 'tool', type: 'button', testid: `cand-down-${i}-${j}`, 'aria-label': `Move ${who} down`, disabled: j === post.candidates.length - 1,
            onclick: () => { moveItem(post.candidates, j, 1); rerender(); } }, '↓'),
          h('button', { class: 'tool danger-text', type: 'button', testid: `cand-remove-${i}-${j}`, 'aria-label': `Remove ${who}`,
            onclick: () => { post.candidates.splice(j, 1); rerender(); } }, 'Remove'),
          c.photo ? h('button', { class: 'tool', type: 'button', testid: `cand-photo-remove-${i}-${j}`, onclick: () => { delete c.photo; rerender(); } }, 'Remove photo') : null)));
  }

  function postCard(post, i) {
    const label = post.title.trim() || `post ${i + 1}`;
    const removePost = () => {
      const go = () => { draft.posts.splice(i, 1); rerender(); };
      if (post.candidates.length) askConfirm(`Remove the post "${label}" and its ${post.candidates.length} candidate(s)?`, 'Remove post', go);
      else go();
    };
    return h('section', { class: 'card post', testid: `post-${i}` },
      h('label', { for: `post-title-${i}` }, `Post ${i + 1}`),
      textInput(post.title, { id: `post-title-${i}`, testid: `post-title-${i}`, placeholder: 'For example: President' }, (v) => { post.title = v; }),
      h('div', { class: 'tools' },
        h('button', { class: 'tool', type: 'button', testid: `post-up-${i}`, 'aria-label': `Move ${label} up`, disabled: i === 0,
          onclick: () => { moveItem(draft.posts, i, -1); rerender(); } }, '↑ Move up'),
        h('button', { class: 'tool', type: 'button', testid: `post-down-${i}`, 'aria-label': `Move ${label} down`, disabled: i === draft.posts.length - 1,
          onclick: () => { moveItem(draft.posts, i, 1); rerender(); } }, '↓ Move down'),
        h('button', { class: 'tool danger-text', type: 'button', testid: `post-remove-${i}`, onclick: removePost }, 'Remove post')),
      h('p', { class: 'help' }, 'Candidates appear on the ballot in this order.'),
      h('ol', { class: 'cands' }, post.candidates.map((c, j) => candidateRow(post, i, c, j))),
      h('button', { class: 'btn', type: 'button', testid: `add-candidate-${i}`, onclick: () => {
        post.candidates.push({ name: '' });
        ui.focus = `cand-name-${i}-${post.candidates.length - 1}`;
        rerender();
      } }, '+ Add candidate'));
  }

  const isEmpty = () => !draft.electionName.trim() && draft.posts.every((p) => p.candidates.length === 0);

  const openInput = h('input', {
    type: 'file', accept: '.json,application/json', hidden: true, testid: 'open-file',
    onchange: async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      let next;
      try {
        next = configToDraft(parseConfig(await file.text()));
      } catch (err) {
        ui.message = `That file could not be opened: ${err.message}`;
        render();
        return;
      }
      const go = () => { draft = next; ui.message = `Opened "${file.name}".`; rerender(); };
      if (isEmpty()) go();
      else askConfirm('Replace everything in the form with this file?', 'Replace', go);
    },
  });

  function editScreen() {
    const boothsInput = h('input', {
      type: 'number', id: 'booths', min: 1, max: 20, step: 1, inputmode: 'numeric', value: String(draft.booths), testid: 'booths-input',
      oninput: (e) => { draft.booths = e.target.value === '' ? NaN : Number(e.target.value); changed(); },
    });
    return h('main', { class: 'screen create' },
      h('h1', {}, 'Create election'),
      h('p', { class: 'help' }, 'Fill this in once candidates are final. Your work is kept on this device as you type.'),
      confirmCard(),
      messageBox,
      h('section', { class: 'card' },
        h('label', { for: 'election-name' }, 'Election name'),
        textInput(draft.electionName, { id: 'election-name', testid: 'election-name-input', placeholder: 'For example: Student Council Election 2026' },
          (v) => { draft.electionName = v; }),
        h('label', { for: 'booths' }, 'Number of booths'),
        boothsInput),
      h('h2', {}, 'Posts'),
      h('p', { class: 'help' }, 'Posts appear on the ballot in this order. Voters must choose one candidate for every post.'),
      draft.posts.map(postCard),
      h('button', { class: 'btn', type: 'button', testid: 'add-post', onclick: () => {
        draft.posts.push({ title: '', candidates: [] });
        ui.focus = `post-title-${draft.posts.length - 1}`;
        rerender();
      } }, '+ Add post'),
      problemsBox,
      previewBtn,
      saveBtn,
      h('h2', {}, 'Other'),
      openInput,
      h('button', { class: 'btn', type: 'button', testid: 'open-file-btn', onclick: () => openInput.click() }, 'Open a saved election file'),
      h('button', { class: 'btn', type: 'button', testid: 'start-over', onclick: () =>
        askConfirm('Clear the whole form and start again?', 'Clear form', () => { draft = newDraft(); ui.message = ''; rerender(); }) }, 'Start over'),
      h('button', { class: 'btn small', type: 'button', testid: 'leave-create', onclick: leave }, 'Back to start'),
    );
  }

  // ---- Preview: the real voter screens, nothing recorded ----
  let preview = null;
  function startPreview() {
    let config;
    try {
      config = draftToConfig(draft);
    } catch {
      return;
    }
    preview = { config, ui: { ballot: { step: 0, selections: {}, fromReview: false } }, view: 'ballot' };
    ui.view = 'preview';
    render();
  }
  function endPreview(message) {
    preview = null;
    ui.view = 'edit';
    ui.message = message;
    render();
  }
  function previewScreen() {
    const ctx = {
      service: { state: { config: preview.config, phase: 'preview' } },
      ui: preview.ui,
      go: (v) => { preview.view = v.name; render(); },
      cancelFlow: () => endPreview(''),
      castBallot: () => endPreview('Preview finished. Nothing was recorded.'),
    };
    const screen = preview.view === 'review' ? reviewScreen(ctx) : ballotScreen(ctx);
    screen.prepend(h('div', { class: 'banner', role: 'status', testid: 'preview-banner' }, 'PREVIEW: nothing is recorded'));
    for (const b of screen.querySelectorAll('[data-testid="cancel-ballot"]')) b.textContent = 'Close preview';
    return screen;
  }

  // ---- Save ----
  const fileName = (name) => `${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'election'}.json`;

  function download() {
    const url = URL.createObjectURL(new Blob([ui.saved.raw], { type: 'application/json' }));
    const a = h('a', { href: url, download: ui.saved.name, hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  async function save() {
    let config;
    try {
      config = draftToConfig(draft);
    } catch (err) {
      ui.message = err.message;
      refreshStatus();
      return;
    }
    ui.saved = { raw: `${JSON.stringify(config, null, 2)}\n`, name: fileName(config.electionName), id: await configId(config), note: '' };
    ui.view = 'saved';
    render();
    download();
  }

  function savedScreen() {
    const s = ui.saved;
    const file = new File([s.raw], s.name, { type: 'application/json' });
    const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
    const note = h('p', { class: 'notice', role: 'status', testid: 'saved-note' }, s.note);
    return h('main', { class: 'screen create' },
      h('h1', {}, 'Election file saved'),
      h('p', {}, 'The file ', h('strong', { testid: 'saved-name' }, s.name), ' has been downloaded to this device.'),
      h('p', {}, 'Write down this Config ID. Every booth and the counting laptop must show the same code after loading the file:'),
      h('p', { class: 'code', testid: 'saved-config-id' }, s.id),
      h('p', { class: 'help' }, 'Next: send this file to each booth device and the counting laptop (for example by WhatsApp, email or a USB stick). On each one choose its role, tap "Load election" with this file, and check the Config ID.'),
      note,
      canShare ? h('button', { class: 'btn big', type: 'button', testid: 'share', onclick: async () => {
        try {
          await navigator.share({ files: [file], title: s.name });
        } catch (err) {
          if (err?.name !== 'AbortError') { s.note = 'Sharing did not work. Use Download again instead.'; render(); }
        }
      } }, 'Share file') : null,
      h('button', { class: 'btn', type: 'button', testid: 'download-again', onclick: download }, 'Download again'),
      h('button', { class: 'btn', type: 'button', testid: 'copy-text', onclick: async () => {
        try {
          await navigator.clipboard.writeText(s.raw);
          s.note = 'File text copied. Paste it into the box on each device\'s setup screen.';
        } catch {
          s.note = 'Could not copy on this device. Use Download again instead.';
        }
        render();
      } }, 'Copy file text'),
      h('button', { class: 'btn', type: 'button', testid: 'back-to-edit', onclick: () => { ui.view = 'edit'; ui.message = ''; render(); } }, 'Back to editing'),
    );
  }

  let left = false;
  async function leave() {
    left = true;
    await saving;
    await store.delete('role');
    onLeave();
  }

  function render() {
    if (left) return;
    const screen = ui.view === 'preview' ? previewScreen() : ui.view === 'saved' ? savedScreen() : editScreen();
    root.replaceChildren(screen);
    if (ui.view === 'edit') refreshStatus();
    if (ui.focus) {
      root.querySelector(`[data-testid="${ui.focus}"]`)?.focus();
      ui.focus = null;
    }
  }

  render();
}
