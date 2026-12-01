// Static markup for the Development orchestration workspace drawer; src/office/ui/dev-view.js fills it.
export default function DevDrawer() {
  return (
    <aside className="drawer drawer--wide drawer--workbench drawer--dev" id="dr-dev" hidden aria-label="Development">
      <header className="dr-head">
        <div className="dr-title">
          <h2>Development</h2>
          <p id="dev-status" role="status">Development orchestration</p>
        </div>
        <button className="icon-btn" type="button" data-close aria-label="Close">
          <span data-icon="x"></span>
        </button>
      </header>

      <div className="tools-nav-bar" role="tablist" id="dev-tabs" aria-label="Development workspace tabs">
        <button className="tools-nav-btn tab is-active" type="button" role="tab" data-dt="dashboard" aria-selected="true" aria-controls="dev-pane-dashboard">Dashboard</button>
        <button className="tools-nav-btn tab" type="button" role="tab" data-dt="new" aria-selected="false" aria-controls="dev-pane-new">New task</button>
        <button className="tools-nav-btn tab" type="button" role="tab" data-dt="models" aria-selected="false" aria-controls="dev-pane-models">Models</button>
        <button className="tools-nav-btn tab" type="button" role="tab" data-dt="task" aria-selected="false" aria-controls="dev-pane-task">Task</button>
      </div>

      <div className="dr-body" id="dev-body">
        <div className="dev-pane" id="dev-pane-dashboard" role="tabpanel">
          <div id="dev-dashboard"></div>
        </div>

        <div className="dev-pane" id="dev-pane-new" role="tabpanel" hidden>
          <form id="dev-new-form" className="tools-section agy-form">
            <b>New development task</b>
            <div className="dev-form-grid">
              <label htmlFor="dev-kind">Kind
                <select id="dev-kind" name="kind" defaultValue="feature">
                  <option value="feature">feature</option>
                  <option value="website">website</option>
                  <option value="skill">skill</option>
                  <option value="refactor">refactor</option>
                  <option value="bugfix">bugfix</option>
                  <option value="api">api</option>
                  <option value="ai-tool">ai-tool</option>
                </select>
              </label>
              <label htmlFor="dev-title">Title
                <input id="dev-title" name="title" type="text" autoComplete="off" placeholder="Short title for this task" />
              </label>
            </div>
            <label htmlFor="dev-master-task">Description (master task)
              <textarea id="dev-master-task" name="masterTask" rows={4} required placeholder="Describe the task, goals, and constraints..."></textarea>
            </label>
            <div className="dev-dir-field">
              <label htmlFor="dev-dir">Project folder (git repository; empty = this My Office project)</label>
              <div className="dev-dir-row">
                <input id="dev-dir" name="dir" type="text" autoComplete="off" placeholder="my-office (default)" />
                <button type="button" className="tb-btn dev-pick-btn" data-pick-for="dev-dir" title="Pick folder" aria-label="Pick project folder"><span data-icon="folder"></span></button>
              </div>
            </div>
            <label htmlFor="dev-criteria">Acceptance criteria (one per line)
              <textarea id="dev-criteria" name="acceptanceCriteria" rows={4} placeholder="One acceptance criterion per line"></textarea>
            </label>
            <div className="dev-form-grid">
              {/* defaults fit My Office: npm test (provider CLIs blocked by tests/no-provider-cli.mjs), then a production build, then the browser e2e smoke run on that build */}
              <label htmlFor="dev-test-cmd">Test command (runs after every fix round)
                <input id="dev-test-cmd" name="testCommand" type="text" autoComplete="off" defaultValue="npm test" placeholder="empty = skip" />
              </label>
              <label htmlFor="dev-reg-cmd">Regression / UI command (runs after the build)
                <input id="dev-reg-cmd" name="regressionCommand" type="text" autoComplete="off" defaultValue="npm run test:e2e:smoke" placeholder="empty = skip" />
              </label>
              <label htmlFor="dev-build-cmd">Build command (runs once at QA)
                <input id="dev-build-cmd" name="buildCommand" type="text" autoComplete="off" defaultValue="npm run build" placeholder="empty = skip" />
              </label>
            </div>
            <div className="dev-form-grid">
              <label htmlFor="dev-model-select">Model
                <select id="dev-model-select" name="model" defaultValue="BEST_AVAILABLE">
                  <option value="BEST_AVAILABLE">BEST_AVAILABLE</option>
                </select>
              </label>
              <label htmlFor="dev-max-corr">Max correction cycles (1-3)
                <input id="dev-max-corr" name="maxCorrections" type="number" min={1} max={3} defaultValue={3} />
              </label>
            </div>
            <button type="submit" className="tb-btn" id="dev-new-submit">Start task</button>
            <p className="agy-muted" id="dev-new-msg" role="status"></p>
          </form>
        </div>

        <div className="dev-pane" id="dev-pane-models" role="tabpanel" hidden>
          <div id="dev-models"></div>
        </div>

        <div className="dev-pane" id="dev-pane-task" role="tabpanel" hidden>
          <div id="dev-task-head"></div>
          <div className="tools-subnav-bar" role="tablist" id="dev-subtabs" aria-label="Task inspection views">
            <button className="tools-subnav-btn is-active" type="button" role="tab" data-dst="monitor" aria-selected="true" aria-controls="dev-subpane-monitor">Monitor</button>
            <button className="tools-subnav-btn" type="button" role="tab" data-dst="reviews" aria-selected="false" aria-controls="dev-subpane-reviews">Reviews</button>
            <button className="tools-subnav-btn" type="button" role="tab" data-dst="iterations" aria-selected="false" aria-controls="dev-subpane-iterations">Iterations</button>
            <button className="tools-subnav-btn" type="button" role="tab" data-dst="quality" aria-selected="false" aria-controls="dev-subpane-quality">Quality</button>
            <button className="tools-subnav-btn" type="button" role="tab" data-dst="delivery" aria-selected="false" aria-controls="dev-subpane-delivery">Delivery</button>
          </div>
          <div className="dev-subpane" id="dev-subpane-monitor" role="tabpanel"></div>
          <div className="dev-subpane" id="dev-subpane-reviews" role="tabpanel" hidden></div>
          <div className="dev-subpane" id="dev-subpane-iterations" role="tabpanel" hidden></div>
          <div className="dev-subpane" id="dev-subpane-quality" role="tabpanel" hidden></div>
          <div className="dev-subpane" id="dev-subpane-delivery" role="tabpanel" hidden></div>
        </div>
      </div>
    </aside>
  );
}
