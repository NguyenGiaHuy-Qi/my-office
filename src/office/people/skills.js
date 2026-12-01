// Character skill registry (data + lookup for skill behaviors).
export const SKILLS = [
  { id: 'bazi', name: 'Coi bát tự', icon: 'sparkle', status: 'ready' },
];

export const skillById = (id) => SKILLS.find((s) => s.id === id) || null;
