// Native OS folder picker button handler: delegates clicks on [data-pick-for] buttons.
import { TOKEN } from '../net/live.js';
import { toast } from './activity.js';

export function setup() {
  document.addEventListener('click', async (e) => {
    const btn = e.target?.closest?.('[data-pick-for]');
    if (!btn || btn.disabled) return;
    const key = btn.dataset.pickFor;
    const input = (key && document.getElementById(key))
      || (key && btn.closest('form')?.querySelector(`[name="${key}"]`));
    if (!input) return;

    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    try {
      const url = `/api/antigravity/pick-folder${TOKEN ? `?k=${encodeURIComponent(TOKEN)}` : ''}`;
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initial: input.value.trim() || undefined }),
      });
      const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
      if (!j.ok) {
        toast(j.error || `HTTP ${r.status}`);
        return;
      }
      if (!j.cancelled && j.path) {
        input.value = j.path;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        if (j.isGitRepo === false) toast('Thư mục này chưa phải git repository — tác vụ cần một git repo');
        input.focus();
      }
    } catch (err) {
      toast(err?.message || 'Could not open folder picker');
    } finally {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
    }
  });
}
