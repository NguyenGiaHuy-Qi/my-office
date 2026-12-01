// Static markup for the Secretary's BaZi ("Coi bát tự") quick reading modal.
// src/office/ui/bazi-view.js binds inputs, computes charts locally, and fills the result pane.
export default function BaziPanel() {
  return (
    <div className="modal bazi-modal" id="bazi-modal" hidden>
      <div className="bazi-card" id="bazi-card" role="dialog" aria-modal="true" aria-labelledby="bazi-title">
        <header className="bazi-head">
          <div className="bazi-title-wrap">
            <h2 id="bazi-title">✦ Bát tự · Tứ trụ</h2>
            <span className="bazi-role-pill">Thư ký</span>
          </div>
          <button className="bazi-close" id="bazi-close" type="button" data-close aria-label="Đóng">×</button>
        </header>

        <div className="bazi-grid">
          <form className="bazi-left" id="bazi-form" noValidate>
            <div className="bazi-field">
              <span className="bazi-label">Giới tính</span>
              <div className="bazi-seg" role="group" aria-label="Giới tính">
                <button type="button" className="bazi-seg-btn" id="bazi-gender-m" data-bazi-gender="male" aria-pressed="true">Nam</button>
                <button type="button" className="bazi-seg-btn" id="bazi-gender-f" data-bazi-gender="female" aria-pressed="false">Nữ</button>
              </div>
            </div>

            <div className="bazi-field">
              <span className="bazi-label">Lịch</span>
              <div className="bazi-seg" role="group" aria-label="Loại lịch">
                <button type="button" className="bazi-seg-btn" id="bazi-cal-solar" data-bazi-cal="solar" aria-pressed="true">Dương lịch</button>
                <button type="button" className="bazi-seg-btn" id="bazi-cal-lunar" data-bazi-cal="lunar" aria-pressed="false">Âm lịch</button>
              </div>
              <label className="bazi-check" id="bazi-leap-wrap" hidden>
                <input type="checkbox" id="bazi-leap" />
                <span>Tháng nhuận</span>
              </label>
            </div>

            <div className="bazi-field">
              <span className="bazi-label">Ngày sinh</span>
              <div className="bazi-date-row">
                <label className="bazi-sub-field">
                  <span>Ngày</span>
                  <input type="number" id="bazi-day" min={1} max={31} inputMode="numeric" placeholder="Ngày" required />
                </label>
                <label className="bazi-sub-field">
                  <span>Tháng</span>
                  <input type="number" id="bazi-month" min={1} max={12} inputMode="numeric" placeholder="Tháng" required />
                </label>
                <label className="bazi-sub-field bazi-sub-field--year">
                  <span>Năm</span>
                  <input type="number" id="bazi-year" min={1900} max={2100} inputMode="numeric" placeholder="Năm" required />
                </label>
              </div>
            </div>

            <div className="bazi-field">
              <div className="bazi-label-row">
                <span className="bazi-label">Giờ sinh</span>
                <label className="bazi-check bazi-check--inline">
                  <input type="checkbox" id="bazi-time-unknown" />
                  <span>Không rõ giờ</span>
                </label>
              </div>
              <div className="bazi-time-row">
                <label className="bazi-sub-field">
                  <span>Giờ</span>
                  <input type="number" id="bazi-hour" min={0} max={23} inputMode="numeric" placeholder="Giờ" />
                </label>
                <span className="bazi-colon" aria-hidden="true">:</span>
                <label className="bazi-sub-field">
                  <span>Phút</span>
                  <input type="number" id="bazi-minute" min={0} max={59} inputMode="numeric" placeholder="Phút" />
                </label>
              </div>
            </div>

            <div className="bazi-field">
              <label className="bazi-label" htmlFor="bazi-place">Nơi sinh</label>
              <select className="bazi-select" id="bazi-place"></select>
              <div className="bazi-custom-place" id="bazi-custom-place" hidden>
                <label className="bazi-sub-field">
                  <span>Kinh độ (°Đ + / °T −)</span>
                  <input type="number" id="bazi-lon" min={-180} max={180} step="0.1" defaultValue="105.0" />
                </label>
                <label className="bazi-sub-field">
                  <span>Múi giờ UTC</span>
                  <input type="number" id="bazi-utc" min={-12} max={14} step="0.5" defaultValue="7" />
                </label>
              </div>
            </div>

            <p className="bazi-error" id="bazi-error" role="alert" hidden></p>

            <button className="bazi-submit" id="bazi-submit" type="submit">Lập Bát Tự</button>
          </form>

          <section className="bazi-right" id="bazi-right" aria-live="polite"></section>
        </div>
      </div>
    </div>
  );
}
