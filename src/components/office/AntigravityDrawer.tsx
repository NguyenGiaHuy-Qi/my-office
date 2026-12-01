// Static markup for the Antigravity Control Center drawer; src/office/ui/antigravity-view.js fills it.
export default function AntigravityDrawer() {
  return (
    <aside className="drawer drawer--wide drawer--workbench drawer--antigravity" id="dr-antigravity" hidden aria-label="Antigravity Control Center">
      <header className="dr-head">
        <div className="dr-title">
          <h2>Antigravity Control Center</h2>
          <p id="agy-status">CLI · ACP · Remote Control · App</p>
        </div>
        <button className="icon-btn" type="button" data-close aria-label="Close">
          <span data-icon="x"></span>
        </button>
      </header>

      <div className="tools-nav-bar" role="tablist" id="agy-tabs">
        <button className="tools-nav-btn tab is-active" type="button" role="tab" data-at="overview" aria-selected="true">Overview</button>
        <button className="tools-nav-btn tab" type="button" role="tab" data-at="sessions" aria-selected="false">Sessions</button>
        <button className="tools-nav-btn tab" type="button" role="tab" data-at="run" aria-selected="false">Run task</button>
        <button className="tools-nav-btn tab" type="button" role="tab" data-at="permissions" aria-selected="false">Permissions <i className="tb-badge" id="agy-perm-badge" hidden></i></button>
        <button className="tools-nav-btn tab" type="button" role="tab" data-at="pipelines" aria-selected="false">Pipelines</button>
      </div>

      <div className="dr-body" id="agy-body">
        <div className="agy-pane" id="agy-pane-overview">
          <div className="tools-section" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <b>Provider health</b>
            <span style={{ display: 'flex', gap: '8px' }}>
              <button id="agy-refresh" type="button" className="tb-btn">Re-check</button>
              <button id="agy-open-app" type="button" className="tb-btn">Open Antigravity App</button>
            </span>
          </div>
          <div id="agy-health" className="agy-grid"></div>
          <div className="tools-section">
            <b>Remote Control daemon</b>
            <p className="agy-muted">Registering the daemon starts a background service on this machine. My Office only does it when you press the button and confirm.</p>
            <div id="agy-rc"></div>
            <span style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
              <button id="agy-rc-start" type="button" className="tb-btn">Start daemon…</button>
              <button id="agy-rc-stop" type="button" className="tb-btn">Stop daemon…</button>
            </span>
          </div>
        </div>

        <div className="agy-pane" id="agy-pane-sessions" hidden>
          <div id="agy-sessions"></div>
          <div id="agy-session-detail"></div>
        </div>

        <div className="agy-pane" id="agy-pane-run" hidden>
          <form id="agy-run-form" className="tools-section agy-form">
            <div className="dev-dir-field">
              <label htmlFor="agy-run-dir">Project folder (a git repository; the task runs in its own worktree)</label>
              <div className="dev-dir-row">
                <input id="agy-run-dir" name="dir" type="text" required autoComplete="off" placeholder={'D:\\path\\to\\repo'} />
                <button type="button" className="tb-btn dev-pick-btn" data-pick-for="agy-run-dir" title="Pick folder" aria-label="Pick project folder"><span data-icon="folder"></span></button>
              </div>
            </div>
            <label>Execution profile
              <select name="profile" defaultValue="autonomous">
                <option value="autonomous">Autonomous CLI</option>
                <option value="supervised">Supervised CLI + App Remote Control</option>
                <option value="acp">Stateful ACP session</option>
              </select>
            </label>
            <label>Mode (CLI profiles)
              <select name="mode" defaultValue="accept-edits">
                <option value="accept-edits">accept-edits</option>
                <option value="plan">plan (read-only)</option>
                <option value="auto">auto</option>
              </select>
            </label>
            <label>Task
              <textarea name="prompt" rows={6} required placeholder="What should Antigravity do?"></textarea>
            </label>
            <button type="submit" className="tb-btn">Start</button>
            <p className="agy-muted" id="agy-run-msg" role="status"></p>
          </form>
        </div>

        <div className="agy-pane" id="agy-pane-permissions" hidden>
          <p className="agy-muted">ACP tool requests outside the task worktree, or shell / delete / network tools, wait here. Unanswered requests are rejected after 5 minutes.</p>
          <div id="agy-perms"></div>
        </div>

        <div className="agy-pane" id="agy-pane-pipelines" hidden>
          <form id="agy-pipe-form" className="tools-section agy-form">
            <b>Claude → Antigravity → Codex pipeline</b>
            <div className="dev-dir-field">
              <label htmlFor="agy-pipe-dir">Project folder</label>
              <div className="dev-dir-row">
                <input id="agy-pipe-dir" name="dir" type="text" required autoComplete="off" placeholder={'D:\\path\\to\\repo'} />
                <button type="button" className="tb-btn dev-pick-btn" data-pick-for="agy-pipe-dir" title="Pick folder" aria-label="Pick project folder"><span data-icon="folder"></span></button>
              </div>
            </div>
            <label>Master task <textarea name="masterTask" rows={4} required></textarea></label>
            <label>Test command (optional, runs in each worktree) <input name="testCommand" type="text" autoComplete="off" placeholder="node --test" /></label>
            <button type="submit" className="tb-btn">Start pipeline</button>
            <p className="agy-muted" id="agy-pipe-msg" role="status"></p>
          </form>
          <div id="agy-pipelines"></div>
        </div>
      </div>
    </aside>
  );
}
