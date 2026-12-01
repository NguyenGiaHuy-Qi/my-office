// Top-bar "More" menu popover: toggle, item selection auto-close, outside click, and keyboard navigation.

export function setup() {
  const btn = document.getElementById('btn-more');
  const pop = document.getElementById('pop-more');
  if (!btn || !pop) return;

  const items = () => [...pop.querySelectorAll('[role="menuitem"]')].filter((el) => !el.hidden);

  const setOpen = (open) => {
    pop.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) {
      for (const [pId, bId] of [['pop-look', 'btn-look'], ['pop-plan', 'btn-plan']]) {
        const p = document.getElementById(pId);
        if (p && !p.hidden) {
          p.hidden = true;
          document.getElementById(bId)?.setAttribute('aria-expanded', 'false');
        }
      }
      items()[0]?.focus();
    }
  };

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(pop.hidden);
  });

  pop.addEventListener('click', (e) => {
    if (e.target.closest('[role="menuitem"], button')) setOpen(false);
  });

  pop.addEventListener('keydown', (e) => {
    const list = items();
    if (!list.length) return;
    const i = list.indexOf(document.activeElement);
    const next = {
      ArrowDown: i < 0 ? 0 : (i + 1) % list.length,
      ArrowUp: i < 0 ? list.length - 1 : (i - 1 + list.length) % list.length,
      Home: 0,
      End: list.length - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    list[next].focus();
  });

  document.addEventListener('click', (e) => {
    if (!pop.hidden && !e.target.closest('#pop-more, #btn-more')) setOpen(false);
  });

  document.getElementById('btn-look')?.addEventListener('click', () => setOpen(false));
  document.getElementById('btn-plan')?.addEventListener('click', () => setOpen(false));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pop.hidden) {
      setOpen(false);
      btn.focus();
    }
  });
}
