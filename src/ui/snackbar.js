// One shared slide-up message for short success confirmations that have no follow-up action.
// Errors, warnings and anything with a button stay inline. Screens call clearSnack() when they change.
// The role=status element is always rendered (never display:none), empty and collapsed until a message,
// so screen readers already know the live region; its text is set a moment after, so the announcement is not missed.
let el = null;
let hideTimer = null;
let showTimer = null;

function ensure() {
  if (!el) {
    el = document.createElement('div');
    el.className = 'snack no-print';
    el.setAttribute('role', 'status');
    el.setAttribute('data-testid', 'snack');
    document.body.append(el);
  }
  return el;
}

export function clearSnack() {
  clearTimeout(hideTimer);
  clearTimeout(showTimer);
  hideTimer = showTimer = null;
  const snack = ensure(); // the live region exists from the first screen on
  snack.classList.remove('show');
  snack.textContent = '';
  document.body.classList.remove('has-snack');
  document.body.style.removeProperty('--snack-pad');
}

export function showSnack(text, { testid = 'snack', ms = 5000 } = {}) {
  clearSnack();
  const snack = ensure();
  snack.setAttribute('data-testid', testid);
  snack.textContent = '';
  showTimer = setTimeout(() => {
    snack.textContent = text;
    snack.classList.add('show'); // restarts the slide-up animation
    // Keep the bottom buttons clear of the bar while it shows.
    document.body.classList.add('has-snack');
    document.body.style.setProperty('--snack-pad', `${snack.offsetHeight + 32}px`);
    hideTimer = setTimeout(clearSnack, ms);
  }, 0);
}
