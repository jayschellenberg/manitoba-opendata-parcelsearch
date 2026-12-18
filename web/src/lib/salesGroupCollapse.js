/*
 * Collapsible Sales Analysis groups (Jason, 2026-12-17): Sales history and
 * Search fold to their title line. A group's title carries
 * .sales-group-toggle; clicking it, or Enter / Space on it, toggles
 * .is-collapsed on the group, and style.css hides everything but the title.
 * The choice is remembered per group in this browser.
 */

const KEY = 'mbps_sales_group_collapsed_v1';

function readState(storage) {
  try { return JSON.parse(storage?.getItem(KEY) || '{}') || {}; } catch { return {}; }
}

function writeState(storage, state) {
  try { storage?.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
}

function apply(group, title, collapsed) {
  group.classList.toggle('is-collapsed', collapsed);
  title.setAttribute('aria-expanded', String(!collapsed));
  const caret = title.querySelector('.sales-group-caret');
  if (caret) caret.textContent = collapsed ? '▸' : '▾';
}

/**
 * @param {ParentNode} [root=document]
 * @param {Storage|null} [storage=localStorage]
 */
export function initSalesGroupCollapse(root = document, storage = globalThis.localStorage ?? null) {
  const state = readState(storage);
  for (const title of root.querySelectorAll('.sales-group-toggle')) {
    const group = title.closest('.sales-group');
    if (!group?.id) continue;
    apply(group, title, !!state[group.id]);
    const toggle = () => {
      const collapsed = !group.classList.contains('is-collapsed');
      apply(group, title, collapsed);
      const next = readState(storage);
      if (collapsed) next[group.id] = true; else delete next[group.id];
      writeState(storage, next);
    };
    title.addEventListener('click', toggle);
    title.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
    });
  }
}
