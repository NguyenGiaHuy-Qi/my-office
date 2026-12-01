// Pre-2025 Vietnamese 63 provinces/cities with capital longitudes to 0.1°,
// sorted alphabetically with Hà Nội and TP. Hồ Chí Minh first, plus a manual foreign/other entry.

const RAW_PROVINCES = [
  ['An Giang', 105.4],
  ['Bà Rịa - Vũng Tàu', 107.2],
  ['Bắc Giang', 106.2],
  ['Bắc Kạn', 105.8],
  ['Bạc Liêu', 105.7],
  ['Bắc Ninh', 106.1],
  ['Bến Tre', 106.4],
  ['Bình Định', 109.2],
  ['Bình Dương', 106.7],
  ['Bình Phước', 106.9],
  ['Bình Thuận', 108.1],
  ['Cà Mau', 105.2],
  ['Cần Thơ', 105.8],
  ['Cao Bằng', 106.3],
  ['Đà Nẵng', 108.2],
  ['Đắk Lắk', 108.0],
  ['Đắk Nông', 107.7],
  ['Điện Biên', 103.0],
  ['Đồng Nai', 106.8],
  ['Đồng Tháp', 105.6],
  ['Gia Lai', 108.0],
  ['Hà Giang', 105.0],
  ['Hà Nam', 105.9],
  ['Hà Tĩnh', 105.9],
  ['Hải Dương', 106.3],
  ['Hải Phòng', 106.7],
  ['Hậu Giang', 105.5],
  ['Hòa Bình', 105.3],
  ['Hưng Yên', 106.1],
  ['Khánh Hòa', 109.2],
  ['Kiên Giang', 105.1],
  ['Kon Tum', 108.0],
  ['Lai Châu', 103.5],
  ['Lâm Đồng', 108.4],
  ['Lạng Sơn', 106.8],
  ['Lào Cai', 104.0],
  ['Long An', 106.4],
  ['Nam Định', 106.2],
  ['Nghệ An', 105.7],
  ['Ninh Bình', 106.0],
  ['Ninh Thuận', 109.0],
  ['Phú Thọ', 105.4],
  ['Phú Yên', 109.3],
  ['Quảng Bình', 106.6],
  ['Quảng Nam', 108.5],
  ['Quảng Ngãi', 108.8],
  ['Quảng Ninh', 107.1],
  ['Quảng Trị', 107.2],
  ['Sóc Trăng', 106.0],
  ['Sơn La', 103.9],
  ['Tây Ninh', 106.1],
  ['Thái Bình', 106.3],
  ['Thái Nguyên', 105.8],
  ['Thanh Hóa', 105.8],
  ['Thừa Thiên Huế', 107.6],
  ['Tiền Giang', 106.4],
  ['Trà Vinh', 106.3],
  ['Tuyên Quang', 105.2],
  ['Vĩnh Long', 106.0],
  ['Vĩnh Phúc', 105.6],
  ['Yên Bái', 104.9],
];

const FEATURED = [
  { id: 'ha-noi', name: 'Hà Nội', longitude: 105.8, utcOffset: 7 },
  { id: 'tp-ho-chi-minh', name: 'TP. Hồ Chí Minh', longitude: 106.7, utcOffset: 7 },
];

const slug = (name) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const OTHER_VN = RAW_PROVINCES.map(([name, longitude]) => ({
  id: slug(name),
  name,
  longitude,
  utcOffset: 7,
})).sort((a, b) => a.name.localeCompare(b.name, 'vi'));

/** All 63 pre-2025 provinces/cities of Vietnam: Hà Nội and TP. Hồ Chí Minh first, then alphabetical. */
export const VN_PLACES = [...FEATURED, ...OTHER_VN];

export const CUSTOM_PLACE_ID = 'other';

export const PLACES = [
  ...VN_PLACES,
  { id: CUSTOM_PLACE_ID, name: 'Nước ngoài / Khác', longitude: 105.0, utcOffset: 7, custom: true },
];

function parseNumberField(value, label, min, max) {
  if (
    value === undefined ||
    value === null ||
    typeof value === 'boolean' ||
    (typeof value === 'string' && value.trim() === '')
  ) {
    throw new RangeError(`${label} không được để trống.`);
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new RangeError(`${label} phải là số hợp lệ trong khoảng ${min} đến ${max}.`);
  }
  return n;
}

/** Resolve a place argument (string name/id or object) into `{ id, name, longitude, utcOffset, custom }`. */
export function resolvePlace(input) {
  if (!input) return VN_PLACES[0];
  if (typeof input === 'string') {
    const key = input.trim().toLowerCase();
    const hit = VN_PLACES.find((p) => p.id === key || p.name.toLowerCase() === key || slug(p.name) === slug(input));
    if (!hit) throw new RangeError(`Không tìm thấy địa danh "${input}".`);
    return { ...hit, custom: false };
  }
  const isCustom = input.id === CUSTOM_PLACE_ID || input.custom === true || (!input.id && ('longitude' in input || 'utcOffset' in input));
  if (!isCustom && input.id) {
    const base = VN_PLACES.find((p) => p.id === input.id || p.name === input.name);
    if (base) return { ...base, custom: false };
  }
  const longitude = parseNumberField(input.longitude, 'Kinh độ', -180, 180);
  const utcOffset = input.utcOffset === undefined && !isCustom
    ? 7
    : input.utcOffset === undefined && !('utcOffset' in input)
      ? 7
      : parseNumberField(input.utcOffset, 'Múi giờ UTC', -12, 14);
  return {
    id: input.id || CUSTOM_PLACE_ID,
    name: input.name || 'Nước ngoài / Khác',
    longitude: Math.round(longitude * 100) / 100,
    utcOffset,
    custom: Boolean(isCustom),
  };
}
