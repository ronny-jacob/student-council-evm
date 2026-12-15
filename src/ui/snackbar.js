// One shared slide-up message for short success confirmations that have no follow-up action.
// Errors, warnings and anything with a button stay inline. Screens call clearSnack() when they change.
let el = null;
let timer = null;

export function clearSnack() {
  clearTimeout(timer);
  timer = null;
  if (el) el.hidden = true;
}

export function showSnack(text, { testid = 'snack', ms = 5000 } = {}) {
  if (!el) {
    el = document.createElement('div');
    el.className = 'snack no-print';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  clearTimeout(timer);
  el.setAttribute('data-testid', testid);
  el.textContent = text;
  // Re-showing restarts the slide-up animation.
  el.hidden = true;
  void el.offsetWidth;
  el.hidden = false;
  timer = setTimeout(clearSnack, ms);
}
