// Enforces a single open side drawer at a time and keeps top-bar trigger states in sync.

export const PAIRS = {
  'btn-control': 'dr-control',
  'btn-orch-workspace': 'dr-orchestration',
  'btn-autonomous-workspace': 'dr-autonomous',
  'btn-reliability-workspace': 'dr-reliability',
  'btn-antigravity': 'dr-antigravity',
  'btn-dev': 'dr-dev',
  'btn-tools': 'dr-tools',
  'btn-studio': 'dr-studio',
};

const MORE_DRAWER_IDS = new Set(
  Object.entries(PAIRS)
    .filter(([btn]) => btn !== 'btn-dev')
    .map(([, dr]) => dr),
);

/**
 * Pure transition helper: given currently open drawer ids and a newly opened drawer id,
 * returns which drawers must close, which stay open, and the synced aria-pressed flags.
 */
export function nextState(openIds, openedId) {
  const unique = [...new Set(openIds || [])].filter(Boolean);
  if (!openedId) {
    const keep = unique.length > 1 ? [unique[unique.length - 1]] : unique;
    const keepSet = new Set(keep);
    return {
      open: keep,
      close: unique.filter((id) => !keepSet.has(id)),
      pressed: Object.fromEntries(Object.entries(PAIRS).map(([btn, dr]) => [btn, keepSet.has(dr)])),
      morePressed: keep.some((id) => MORE_DRAWER_IDS.has(id)),
    };
  }
  return {
    open: [openedId],
    close: unique.filter((id) => id !== openedId),
    pressed: Object.fromEntries(Object.entries(PAIRS).map(([btn, dr]) => [btn, dr === openedId])),
    morePressed: MORE_DRAWER_IDS.has(openedId),
  };
}

export function setup() {
  const entries = Object.entries(PAIRS)
    .map(([btnId, drId]) => ({ btnId, drId, dr: document.getElementById(drId) }))
    .filter((entry) => entry.dr);
  if (!entries.length) return;

  const byId = new Map(entries.map((e) => [e.drId, e.dr]));
  const wasHidden = new Map(entries.map((e) => [e.dr, e.dr.hidden]));
  let reconciling = false;

  const syncButtons = (state) => {
    for (const [btnId, pressed] of Object.entries(state.pressed)) {
      document.getElementById(btnId)?.setAttribute('aria-pressed', String(pressed));
    }
    document.getElementById('btn-more')?.setAttribute('aria-pressed', String(state.morePressed));
  };

  const reconcile = (openedId) => {
    if (reconciling) return;
    reconciling = true;
    try {
      const openIds = entries.filter((e) => !e.dr.hidden).map((e) => e.drId);
      const next = nextState(openIds, openedId);
      for (const id of next.close) {
        const dr = byId.get(id);
        if (dr && !dr.hidden) {
          const closeBtn = dr.querySelector('[data-close]');
          if (closeBtn) closeBtn.click();
          else dr.hidden = true;
          wasHidden.set(dr, dr.hidden);
        }
      }
      syncButtons(next);
    } finally {
      reconciling = false;
    }
  };

  const observer = new MutationObserver((mutations) => {
    let openedId = null;
    for (const m of mutations) {
      const dr = m.target;
      const prev = wasHidden.get(dr);
      const curr = dr.hidden;
      wasHidden.set(dr, curr);
      if (prev === true && curr === false) openedId = dr.id;
    }
    reconcile(openedId);
  });

  for (const { dr } of entries) {
    observer.observe(dr, { attributes: true, attributeFilter: ['hidden'] });
  }
  reconcile(null);
}
