// Static markup for Character Studio ("Xưởng nhân vật"); src/office/ui/studio-view.js fills it.
export default function StudioDrawer() {
  return (
    <aside className="drawer drawer--wide drawer--workbench drawer--studio" id="dr-studio" hidden aria-label="Xưởng nhân vật">
      <header className="dr-head">
        <div className="dr-title">
          <h2>Xưởng nhân vật</h2>
          <p id="studio-status" role="status">Xem, phối màu và thiết kế trang phục</p>
        </div>
        <button className="icon-btn" type="button" data-close aria-label="Đóng">
          <span data-icon="x"></span>
        </button>
      </header>

      <div className="tools-nav-bar" role="tablist" id="studio-tabs" aria-label="Xưởng nhân vật">
        <button className="tools-nav-btn tab is-active" type="button" role="tab" data-st="design" aria-selected="true" aria-controls="studio-pane-design">Thiết kế</button>
        <button className="tools-nav-btn tab" type="button" role="tab" data-st="gallery" aria-selected="false" aria-controls="studio-pane-gallery">Bộ sưu tập</button>
        <button className="tools-nav-btn tab" type="button" role="tab" data-st="presets" aria-selected="false" aria-controls="studio-pane-presets">Mẫu đã lưu</button>
      </div>

      <div className="dr-body" id="studio-body">
        <div className="studio-pane" id="studio-pane-design" role="tabpanel">
          <div className="studio-design">
            <div className="studio-preview-col">
              <div className="studio-stage" id="studio-canvas-slot"></div>
              <div className="studio-stage-bar">
                <button type="button" className="btn btn--sm" id="studio-spin-tgl" aria-pressed="true">Tạm dừng xoay</button>
                <label className="studio-pose-wrap">Dáng
                  <select id="studio-pose" defaultValue="idle">
                    <option value="idle">Đứng</option>
                    <option value="walk">Đi bộ</option>
                    <option value="hand">Vẫy tay</option>
                    <option value="coffee">Cầm cà phê</option>
                    <option value="phone">Xem điện thoại</option>
                    <option value="type">Ngồi gõ phím</option>
                  </select>
                </label>
              </div>
              <div className="studio-stage-acts">
                <button type="button" className="btn btn--sm" id="studio-random">Ngẫu nhiên</button>
                <button type="button" className="btn btn--primary btn--sm" id="studio-save">Lưu thành mẫu</button>
              </div>
            </div>
            <div className="studio-controls-col" id="studio-controls"></div>
          </div>
        </div>

        <div className="studio-pane" id="studio-pane-gallery" role="tabpanel" hidden>
          <div className="studio-gallery" id="studio-gallery"></div>
        </div>

        <div className="studio-pane" id="studio-pane-presets" role="tabpanel" hidden>
          <div className="studio-presets" id="studio-presets"></div>
        </div>
      </div>
    </aside>
  );
}
