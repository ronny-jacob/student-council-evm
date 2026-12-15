// One shared slide-up message for short success confirmations that have no follow-up action.
// Errors, warnings and anything with a button stay inline. Screens call clearSnack() when they change.
// The element lives in the page from the first call (empty and hidden) so screen readers already
// know the live region; its text is set a moment after, so the announcement is not missed.
let el = null;
let hideTimer = null;
let showTimer = null;

function ensure() {
  if (!el) {
    el = document.createElement('div');
    el.className = 'snack no-print';
    el.setAttribute('role', 'status');
    el.hidden = true;
    document.body.append(el);
  }
  return el;
}

export function clearSnack() {
  clearTimeout(hideTimer);
  clearTimeout(showTimer);
  hideTimer = showTimer = null;
  if (el) el.hidden = true;
  document.body.classList.remove('has-snack');
  document.body.style.removeProperty('padding-bottom');
}

export function showSnack(text, { testid = 'snack', ms = 5000 } = {}) {
  clearSnack();
  const snack = ensure();
  snack.setAttribute('data-testid', testid);
  snack.textContent = '';
  showTimer = setTimeout(() => {
    snack.textContent = text;
    snack.hidden = false; // restarts the slide-up animation
    // Keep the bottom buttons clear of the bar while it shows.
    document.body.classList.add('has-snack');
    document.body.style.paddingBottom = `${snack.offsetHeight + 32}px`;
    hideTimer = setTimeout(clearSnack, ms);
  }, 0);
}
