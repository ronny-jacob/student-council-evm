import { h, setChildren, warnIcon, codePanel } from './dom.js';
import { showSnack, clearSnack } from './snackbar.js';
import { newDraft, draftProblems, draftToConfig, configToDraft, moveItem } from '../election-draft.js';
import { parseConfig, configId } from '../config.js';
import { shrinkPhoto } from '../photo.js';
import { ballotScreen, reviewScreen } from './booth-screens/ballot.js';

// "Create election": a form that builds the election file. The draft is saved on the device
// (key 'draft') after every change. Text inputs update the draft in place without re-rendering,
// so typing never loses focus; structural changes (add, remove, move, photo) re-render.
export async function mountCreate(root, store, { onLeave }) {
  let draft = (await store.get('draft')) ?? newDraft();
  const ui = { view: 'edit', confirm: null, message: '', error: '', saveError: false, saved: null, focus: null, photosPending: 0 };
  let saving = Promise.resolve();
  let lastUrl = null;

  const persist = () => {
    const copy = structuredClone(draft);
    saving = saving.then(() => store.put('draft', copy)).then(
      () => { if (ui.saveError) { ui.saveError = false; refreshStatus(); } },
      () => { ui.saveError = true; refreshStatus(); },
    );
  };
  const say = (message) => { ui.message = message; ui.error = ''; };
  const fail = (error) => { ui.error = error; ui.message = ''; };
  const changed = () => { persist(); refreshStatus(); };
  const rerender = () => { persist(); render(); };

  // Live parts of the edit screen, refreshed on every keystroke.
  const problemsBox = h('div', { class: 'card problems', testid: 'problems' });
  const messageBox = h('p', { class: 'notice', role: 'status', testid: 'create-message' });
  const errorBox = h('p', { class: 'error-box', role: 'alert', testid: 'create-error' });
  const previewBtn = h('button', { class: 'btn', type: 'button', testid: 'preview', onclick: startPreview }, 'Preview Ballot');
  const saveBtn = h('button', { class: 'btn big', type: 'button', testid: 'save', onclick: save }, 'Save Election File');

  function refreshStatus() {
    const problems = draftProblems(draft);
    setChildren(problemsBox, 
      problems.length
        ? h('div', {}, h('strong', {}, 'Still to do before saving:'), h('ul', {}, problems.map((p) => h('li', {}, p))))
        : h('strong', { class: 'ok-text' }, 'Ready to save.'),
    );
    const busy = ui.photosPending > 0;
    if (busy) problemsBox.append(h('p', { testid: 'photo-busy' }, 'Processing photo…'));
    previewBtn.disabled = problems.length > 0 || busy;
    saveBtn.disabled = problems.length > 0 || busy;
    messageBox.textContent = ui.message;
    errorBox.textContent = [
      ui.saveError ? 'Could not save your work on this device. Save the election file before closing the app.' : '',
      ui.error,
    ].filter(Boolean).join(' ');
  }

  const textInput = (value, attrs, onInput) =>
    h('input', { type: 'text', value, maxlength: 80, autocomplete: 'off', ...attrs, oninput: (e) => { onInput(e.target.value); changed(); } });

  // While a confirm is showing, the form is hidden, so nothing can change what it refers to.
  function askConfirm(text, yesLabel, onYes) {
    ui.confirm = { text, yesLabel, onYes };
    ui.focus = 'confirm-no';
    render();
    window.scrollTo(0, 0);
  }

  function confirmCard() {
    const c = ui.confirm;
    if (!c) return null;
    return h('div', { class: 'card confirm', role: 'alertdialog', testid: 'create-confirm' },
      h('p', {}, h('strong', {}, c.text)),
      h('div', { class: 'row' },
        h('button', { class: 'btn danger-text', type: 'button', testid: 'confirm-yes', onclick: () => { ui.confirm = null; c.onYes(); } }, warnIcon(), c.yesLabel),
        h('button', { class: 'btn', type: 'button', testid: 'confirm-no', onclick: () => { ui.confirm = null; render(); } }, 'Cancel')));
  }

  function candidateRow(post, i, c, j) {
    const photoInput = h('input', {
      type: 'file', accept: 'image/*', hidden: true, testid: `cand-photo-${i}-${j}`,
      onchange: async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        ui.photosPending += 1;
        refreshStatus();
        try {
          c.photo = await shrinkPhoto(file);
          ui.error = '';
        } catch (err) {
          fail(err.message);
        } finally {
          ui.photosPending -= 1;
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
            onclick: () => moveCandidate(post, c, -1, 'up') }, '↑'),
          h('button', { class: 'tool', type: 'button', testid: `cand-down-${i}-${j}`, 'aria-label': `Move ${who} down`, disabled: j === post.candidates.length - 1,
            onclick: () => moveCandidate(post, c, 1, 'down') }, '↓'),
          h('button', { class: 'tool danger-text', type: 'button', testid: `cand-remove-${i}-${j}`, 'aria-label': `Remove ${who}`,
            onclick: () => removeCandidate(post, c) }, warnIcon(), 'Remove'),
          c.photo ? h('button', { class: 'tool', type: 'button', testid: `cand-photo-remove-${i}-${j}`, 'aria-label': `Remove photo of ${who}`,
            onclick: () => { delete c.photo; rerender(); } }, 'Remove Photo') : null)));
  }

  function moveCandidate(post, c, delta, dir) {
    const j = post.candidates.indexOf(c);
    if (j < 0) return;
    moveItem(post.candidates, j, delta);
    const k = post.candidates.indexOf(c);
    ui.focus = `cand-${k === 0 || k === post.candidates.length - 1 ? 'name' : dir}-${draft.posts.indexOf(post)}-${k}`;
    rerender();
  }

  function removeCandidate(post, c) {
    const go = () => {
      const j = post.candidates.indexOf(c);
      if (j >= 0) post.candidates.splice(j, 1);
      ui.focus = `add-candidate-${draft.posts.indexOf(post)}`;
      rerender();
    };
    if (c.name.trim() || c.photo) askConfirm(`Remove ${c.name.trim() || 'this candidate'} from ${post.title.trim() || 'this post'}?`, 'Remove Candidate', go);
    else go();
  }

  function postCard(post, i) {
    const label = post.title.trim() || `post ${i + 1}`;
    const removePost = () => {
      const go = () => {
        const k = draft.posts.indexOf(post);
        if (k >= 0) draft.posts.splice(k, 1);
        ui.focus = 'add-post';
        rerender();
      };
      if (post.candidates.length) askConfirm(`Remove the post "${label}" and its ${post.candidates.length} candidate(s)?`, 'Remove Post', go);
      else go();
    };
    return h('section', { class: 'card post', testid: `post-${i}` },
      h('label', { for: `post-title-${i}` }, `Post ${i + 1}`),
      textInput(post.title, { id: `post-title-${i}`, testid: `post-title-${i}`, placeholder: 'For example: President' }, (v) => { post.title = v; }),
      h('div', { class: 'tools' },
        h('button', { class: 'tool', type: 'button', testid: `post-up-${i}`, 'aria-label': `Move ${label} up`, disabled: i === 0,
          onclick: () => movePost(post, -1, 'up') }, '↑ Move Up'),
        h('button', { class: 'tool', type: 'button', testid: `post-down-${i}`, 'aria-label': `Move ${label} down`, disabled: i === draft.posts.length - 1,
          onclick: () => movePost(post, 1, 'down') }, '↓ Move Down'),
        h('button', { class: 'tool danger-text', type: 'button', testid: `post-remove-${i}`, 'aria-label': `Remove post ${label}`, onclick: removePost }, warnIcon(), 'Remove Post')),
      h('p', { class: 'help' }, 'Candidates appear on the ballot in this order.'),
      h('ol', { class: 'cands' }, post.candidates.map((c, j) => candidateRow(post, i, c, j))),
      h('button', { class: 'btn', type: 'button', testid: `add-candidate-${i}`, onclick: () => {
        post.candidates.push({ name: '' });
        ui.focus = `cand-name-${i}-${post.candidates.length - 1}`;
        rerender();
      } }, '+ Add Candidate'));
  }

  function movePost(post, delta, dir) {
    const i = draft.posts.indexOf(post);
    if (i < 0) return;
    moveItem(draft.posts, i, delta);
    const k = draft.posts.indexOf(post);
    ui.focus = k === 0 || k === draft.posts.length - 1 ? `post-title-${k}` : `post-${dir}-${k}`;
    rerender();
  }

  const isEmpty = () => !draft.electionName.trim() && draft.posts.every((p) => p.candidates.length === 0);

  const openInput = h('input', {
    type: 'file', accept: '.json,application/json', hidden: true, testid: 'open-file',
    onchange: async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      let next;
      let note = '';
      try {
        const opened = parseConfig(await file.text());
        next = configToDraft(opened);
        // Hand-written files get new ids and tidied names when saved here, so warn if the code will change.
        if (draftProblems(next).length === 0 && (await configId(draftToConfig(next))) !== (await configId(opened))) {
          note = ` Saving it here will give it a new Config ID (it was ${await configId(opened)}), so every device must load the new file.`;
        }
      } catch (err) {
        fail(`That file could not be opened: ${err.message}`);
        render();
        return;
      }
      const go = () => { draft = next; say(`Opened "${file.name}".${note}`); rerender(); };
      if (isEmpty()) go();
      else askConfirm('Replace everything in the form with this file?', 'Replace', go);
    },
  });

  function editScreen() {
    if (ui.confirm) return h('main', { class: 'screen surface create' }, h('h1', {}, 'Create Election'), confirmCard());
    const boothsInput = h('input', {
      type: 'number', id: 'booths', min: 1, max: 20, step: 1, inputmode: 'numeric', value: String(draft.booths), testid: 'booths-input',
      oninput: (e) => { draft.booths = e.target.value === '' ? NaN : Number(e.target.value); changed(); },
    });
    return h('main', { class: 'screen surface create' },
      h('h1', {}, 'Create Election'),
      h('p', { class: 'help' }, 'Fill this in once candidates are final. Your work is kept on this device as you type.'),
      messageBox,
      errorBox,
      h('section', { class: 'card' },
        h('label', { for: 'election-name' }, 'Election Name'),
        textInput(draft.electionName, { id: 'election-name', testid: 'election-name-input', placeholder: 'For example: Student Council Election 2026' },
          (v) => { draft.electionName = v; }),
        h('label', { for: 'booths' }, 'Number of Booths'),
        boothsInput),
      h('h2', {}, 'Posts'),
      h('p', { class: 'help' }, 'Posts appear on the ballot in this order. Voters must choose one candidate for every post.'),
      draft.posts.map(postCard),
      h('button', { class: 'btn', type: 'button', testid: 'add-post', onclick: () => {
        draft.posts.push({ title: '', candidates: [] });
        ui.focus = `post-title-${draft.posts.length - 1}`;
        rerender();
      } }, '+ Add Post'),
      problemsBox,
      previewBtn,
      saveBtn,
      h('h2', {}, 'Other'),
      openInput,
      h('button', { class: 'btn', type: 'button', testid: 'open-file-btn', onclick: () => openInput.click() }, 'Open a Saved Election File'),
      h('button', { class: 'btn', type: 'button', testid: 'start-over', onclick: () =>
        askConfirm('Clear the whole form and start again?', 'Clear Form', () => { draft = newDraft(); say(''); rerender(); }) }, 'Start Over'),
      h('button', { class: 'btn small', type: 'button', testid: 'leave-create', onclick: leave }, 'Back to Start'),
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
    say(message);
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
    for (const b of screen.querySelectorAll('[data-testid="cancel-ballot"]')) b.textContent = 'Close Preview';
    return screen;
  }

  // ---- Save ----
  const fileName = (name) => `${name.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'election'}.json`;

  // The previous link is only revoked at the next download (or on leaving), so a slow
  // "Download?" sheet on iOS never finds it gone.
  function download() {
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(new Blob([ui.saved.raw], { type: 'application/json' }));
    const a = h('a', { href: lastUrl, download: ui.saved.name, hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
  }

  async function save() {
    let config;
    try {
      config = draftToConfig(draft);
    } catch (err) {
      fail(err.message);
      refreshStatus();
      return;
    }
    ui.saved = { raw: `${JSON.stringify(config, null, 2)}\n`, name: fileName(config.electionName), id: '', note: '' };
    download(); // before any await, while the tap still counts as the user's
    ui.saved.id = await configId(config);
    ui.view = 'saved';
    render();
  }

  function savedScreen() {
    const s = ui.saved;
    const file = new File([s.raw], s.name, { type: 'application/json' });
    const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
    const note = h('p', { class: 'notice', role: 'status', testid: 'saved-note' }, s.note);
    const tooLongToPaste = s.raw.length > 60_000;
    return h('main', { class: 'screen surface create' },
      h('h1', {}, 'Election File Saved'),
      h('p', {}, 'The file ', h('strong', { testid: 'saved-name' }, s.name), ' should now be in this device\'s downloads. If it is not, tap Download again.'),
      h('p', {}, 'Write down this Config ID. Every booth and the counting laptop must show the same code after loading the file:'),
      codePanel({ label: 'Config ID', code: s.id, testid: 'saved-config-id' }),
      h('p', { class: 'help' }, 'Next: send this file to each booth device and the counting laptop (for example by WhatsApp, email or a USB stick). On each one choose its role, choose this file (it loads at once), and check the Config ID.'),
      note,
      canShare ? h('button', { class: 'btn big', type: 'button', testid: 'share', onclick: async () => {
        try {
          await navigator.share({ files: [file], title: s.name });
        } catch (err) {
          if (err?.name !== 'AbortError') { s.note = 'Sharing did not work. Use Download again instead.'; render(); }
        }
      } }, 'Share File') : null,
      canShare ? null : h('p', { class: 'help', testid: 'share-hint' }, 'To send it by WhatsApp, attach the downloaded file as a Document. Do not paste it as a message.'),
      h('button', { class: 'btn', type: 'button', testid: 'download-again', onclick: download }, 'Download Again'),
      tooLongToPaste ? null : h('p', { class: 'help', testid: 'copy-help' }, 'To paste it instead of sending the file, tap Copy file text, then paste it into the box on each device\'s setup screen.'),
      tooLongToPaste ? h('p', { class: 'help', testid: 'copy-hidden' }, 'This file is too long to copy and paste because of its photos. Send the file itself.') : h('button', { class: 'btn', type: 'button', testid: 'copy-text', onclick: async () => {
        try {
          await navigator.clipboard.writeText(s.raw);
          s.note = '';
          ui.snack = 'File text copied.';
        } catch {
          s.note = 'Could not copy on this device. Use Download again instead.';
        }
        render();
      } }, 'Copy File Text'),
      h('button', { class: 'btn', type: 'button', testid: 'back-to-edit', onclick: () => { ui.view = 'edit'; say(''); render(); } }, 'Back to Editing'),
    );
  }

  let left = false;
  async function leave() {
    left = true;
    clearSnack();
    await saving;
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    root.removeEventListener('click', guard, true);
    await store.delete('role');
    onLeave();
  }

  function render() {
    if (left) return;
    const screen = ui.view === 'preview' ? previewScreen() : ui.view === 'saved' ? savedScreen() : editScreen();
    setChildren(root, screen);
    clearSnack();
    if (ui.snack) { showSnack(ui.snack); ui.snack = null; }
    if (ui.view === 'edit') refreshStatus();
    if (ui.focus) {
      root.querySelector(`[data-testid="${ui.focus}"]`)?.focus();
      ui.focus = null;
    }
  }

  // A quick double tap sends a second click (detail 2) that would land on whatever moved under
  // the finger after the first one re-rendered, so ignore it.
  const guard = (e) => { if (e.detail > 1) { e.stopPropagation(); e.preventDefault(); } };
  root.addEventListener('click', guard, true);

  render();
}
