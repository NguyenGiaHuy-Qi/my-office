// Original concise Vietnamese reading generator for quick BaZi overview.

import { findCurrentDaiVan } from './pillars.js';

const pad2 = (n) => String(n).padStart(2, '0');
const fmtDate = (d) => `${pad2(d.day)}/${pad2(d.month)}/${d.year}`;
const ymdKey = (d) => d.year * 10000 + d.month * 100 + d.day;

const DM_NATURES = {
  Giáp: 'Nhật chủ Giáp Mộc tựa cây đại thụ vươn thẳng: bạn có chủ kiến rõ ràng, coi trọng chữ tín và sẵn sàng gánh vác phần việc lớn. Khi tìm được mục tiêu xứng đáng, sự kiên định tự nhiên sẽ kéo mọi người đi cùng bạn.',
  Ất: 'Nhật chủ Ất Mộc như nhành hoa cỏ mềm dẻo: bạn tinh tế, khéo ứng biến và biết tìm đường vòng thông minh thay vì đối đầu trực diện. Sự bền bỉ âm thầm giúp bạn trụ vững qua nhiều thay đổi.',
  Bính: 'Nhật chủ Bính Hỏa tựa nắng ban mai ấm áp: bạn cởi mở, nhiệt thành và dễ truyền năng lượng tích cực cho tập thể. Giữ nhịp nghỉ đều đặn sẽ giúp ánh sáng ấy bền lâu hơn thay vì cháy vội.',
  Đinh: 'Nhật chủ Đinh Hỏa như ngọn đèn đêm bền bỉ: bạn sâu sắc, quan sát tinh và hết lòng với những điều mình thực sự tin tưởng. Sự tập trung lặng lẽ thường tạo ra bước ngoặt bất ngờ nhất.',
  Mậu: 'Nhật chủ Mậu Thổ ví như núi đá vững chãi: bạn điềm tĩnh, đáng tin cậy và tạo cảm giác an toàn cho người xung quanh. Thêm một chút linh hoạt khi cơ hội mới gõ cửa sẽ giúp bạn tiến xa hơn.',
  Kỷ: 'Nhật chủ Kỷ Thổ tựa mảnh đất phù sa nuôi dưỡng: bạn chu đáo, thực tế và giỏi thu xếp hậu cần cho cả nhóm. Đừng quên dành khoảng trống cho nhu cầu của riêng mình trước khi lo cho mọi người.',
  Canh: 'Nhật chủ Canh Kim như thanh thép được tôi luyện: bạn dứt khoát, thẳng thắn, trọng công bằng và hành động nhanh khi đã quyết. Tiết chế đôi chút góc cạnh trong lời nói sẽ giúp kết nối êm thuận hơn.',
  Tân: 'Nhật chủ Tân Kim tựa món trang sức tinh xảo: bạn có gu thẩm mỹ nhạy bén, kỹ tính và dễ nhận ra chi tiết người khác bỏ sót. Đặt niềm tin vào giá trị cốt lõi của mình giúp bạn bớt áp lực cầu toàn.',
  Nhâm: 'Nhật chủ Nhâm Thủy như dòng sông lớn rộng mở: bạn thông minh, ưa khám phá và nhìn thấy bức tranh rộng nhanh hơn số đông. Neo lại bằng kỷ luật nhỏ mỗi ngày sẽ giữ hướng đi thật sắc nét.',
  Quý: 'Nhật chủ Quý Thủy tựa giọt sương mai dịu dàng: bạn giàu trực giác, đồng cảm sâu và uyển chuyển trong giao tiếp. Chọn lọc môi trường phù hợp sẽ giúp sự nhạy cảm ấy trở thành thế mạnh sáng tạo.',
};

const STRENGTH_NOTES = {
  'Thân vượng': 'Bản mệnh vững vàng, nội lực dồi dào — hợp với việc chủ động mở lối và chia sẻ bớt áp lực qua hành động thực tế.',
  'Thân nhược': 'Bản mệnh thiên về sự mềm mỏng, nhạy với ngoại cảnh — nên ưu tiên cộng sự ăn ý và bồi đắp nền tảng trước khi dàn trải sức.',
  'Trung hòa': 'Âm dương ngũ hành cân bằng vừa phải — bạn dễ thích nghi với nhiều hoàn cảnh mà không bị thái quá về một cực nào.',
};

const ELEMENT_TIPS = {
  Mộc: 'xanh lá, hướng Đông',
  Hỏa: 'đỏ ấm, cam hoặc tím, hướng Nam',
  Thổ: 'vàng đất, nâu ấm, trung tâm hoặc Đông Bắc / Tây Nam',
  Kim: 'trắng sáng, ánh kim, hướng Tây',
  Thủy: 'xanh dương, đen than, hướng Bắc',
};

/** Generate 4 short original Vietnamese paragraphs summarizing the BaZi chart. */
export function quickReading(result, now = new Date()) {
  const { dayMaster, strength, elements, missingElements, daiVan } = result;
  const p1 = DM_NATURES[dayMaster.name] || DM_NATURES.Giáp;

  const vn = new Date(now.getTime() + 7 * 3600000);
  const today = {
    year: vn.getUTCFullYear(),
    month: vn.getUTCMonth() + 1,
    day: vn.getUTCDate(),
  };
  const todayLabel = fmtDate(today);
  const curDv = findCurrentDaiVan(result, now);
  const firstDv = daiVan.pillars[0];
  const startAgeText = firstDv
    ? (firstDv.startMonths ? `${firstDv.startAge} tuổi ${firstDv.startMonths} tháng` : `${firstDv.startAge} tuổi`)
    : '';
  const dvNote = curDv
    ? `Theo lịch hiện tại (${todayLabel}), bạn đang ở đại vận ${curDv.name} (${fmtDate(curDv.startDate)} – ${fmtDate(curDv.endDate)}, từ ${curDv.startAge} tuổi).`
    : firstDv && ymdKey(today) < ymdKey(firstDv.startDate)
      ? `Hiện tại (${todayLabel}) bạn chưa bước vào đại vận đầu tiên (${firstDv.name} bắt đầu từ ${fmtDate(firstDv.startDate)}, ${startAgeText}).`
      : `Chu kỳ đại vận chính giúp bạn quan sát nhịp chuyển biến lớn theo từng mười năm.`;

  const p2 = `${strength.label} (${strength.supportPct}%): ${STRENGTH_NOTES[strength.label]} ${dvNote}`;

  const sorted = Object.entries(elements).sort((a, b) => b[1] - a[1]);
  const [domName, domPct] = sorted[0];
  let p3 = `Ngũ hành nổi trội nhất là ${domName} (${domPct}%).`;
  if (missingElements.length) {
    const tips = missingElements.map((e) => `${e} (${ELEMENT_TIPS[e]})`).join('; ');
    p3 += ` Hành khuyết trong lá số gồm ${missingElements.join(', ')}; có thể bổ sung nhẹ nhàng qua sắc thái ${tips}.`;
  } else {
    const [lowName] = sorted[sorted.length - 1];
    p3 += ` Ngũ hành có đủ cả năm hành; có thể điểm xuyết thêm hành nhẹ nhất là ${lowName} (${ELEMENT_TIPS[lowName]}).`;
  }

  const p4 = 'Chỉ mang tính tham khảo, giải trí.';
  return [p1, p2, p3, p4].join('\n\n');
}
