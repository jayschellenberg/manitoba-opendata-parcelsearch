/*
 * Typing a MAO municipality number into a municipality <select> picks it
 * (Jason, 2026-12-17). The browser's own type-ahead matches the start of an
 * option's text, and the number sits at the end ("Arborg (Town) - 300"), so
 * digits are caught here instead; letters keep the browser's behaviour.
 */

/**
 * The option a typed number points at: the exact number first, else the
 * lowest number starting with those digits.
 *
 * @param {Array<{value: string, label: string}>} options
 * @param {string} digits
 * @returns {string|null} the option's value
 */
export function optionValueForNumber(options, digits) {
  if (!/^\d+$/.test(String(digits || ''))) return null;
  let prefix = null;
  for (const o of options || []) {
    const m = / - (\d+)$/.exec(String(o?.label ?? ''));
    if (!m) continue;
    if (m[1] === digits) return o.value;
    if (m[1].startsWith(digits) && (!prefix || Number(m[1]) < prefix.no)) {
      prefix = { no: Number(m[1]), value: o.value };
    }
  }
  return prefix ? prefix.value : null;
}

/** @param {HTMLSelectElement|null} select */
export function attachMuniNumberTypeAhead(select) {
  if (!select) return;
  let typed = '';
  let timer = null;
  select.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !/^\d$/.test(e.key)) return;
    e.preventDefault();
    clearTimeout(timer);
    typed += e.key;
    timer = setTimeout(() => { typed = ''; }, 1000);
    const opts = [...select.options].map((o) => ({ value: o.value, label: o.textContent || '' }));
    const value = optionValueForNumber(opts, typed);
    if (value != null && value !== select.value) {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
}
