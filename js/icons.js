/**
 * Ícones desenhados à mão em SVG (traço de 1,75, pontas arredondadas).
 * Um conjunto só, coerente, sem dependências externas e disponível offline.
 */

const ICONS = {
  /* Navegação e ações */
  home: '<path d="M3.5 10.8 12 3.8l8.5 7"/><path d="M5.7 9.5v9.2a1.3 1.3 0 0 0 1.3 1.3h10a1.3 1.3 0 0 0 1.3-1.3V9.5"/><path d="M9.7 20v-5.2h4.6V20"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17.4h.01M12 17.4h.01" stroke-width="2.3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5l1.5 1.5M17 17l1.5 1.5M18.5 5.5 17 7M7 17l-1.5 1.5"/>',
  sliders: '<path d="M4 7h8.5M17.5 7H20M4 17h2.5M11.5 17H20"/><circle cx="15" cy="7" r="2.3"/><circle cx="9" cy="17" r="2.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  'plus-square': '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M12 8.2v7.6M8.2 12h7.6"/>',
  close: '<path d="M6.2 6.2 17.8 17.8M17.8 6.2 6.2 17.8"/>',
  'chevron-left': '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  'chevron-right': '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  'chevron-down': '<path d="M5.5 9.5 12 16l6.5-6.5"/>',
  'arrow-right': '<path d="M4.5 12h14.5M13.5 6.5 19.5 12l-6 5.5"/>',
  check: '<path d="M5 12.6 9.5 17 19 7.4"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.4V12l3 1.9"/>',
  trash: '<path d="M4 7h16M9.2 7V4.8h5.6V7M6.5 7l.8 12.1a1.6 1.6 0 0 0 1.6 1.4h6.2a1.6 1.6 0 0 0 1.6-1.4L18.5 7M10 11v5.5M14 11v5.5"/>',
  copy: '<rect x="8.3" y="8.3" width="11.7" height="11.7" rx="3"/><path d="M15.7 8.3V6.7A2.7 2.7 0 0 0 13 4H6.7A2.7 2.7 0 0 0 4 6.7V13a2.7 2.7 0 0 0 2.7 2.7h1.6"/>',
  share: '<path d="M12 15V3.5M8 7.2l4-4 4 4"/><path d="M7.2 10H6a2 2 0 0 0-2 2v6.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V12a2 2 0 0 0-2-2h-1.2"/>',
  download: '<path d="M12 3.5V15M8 11.2l4 4 4-4"/><path d="M4.5 16.8v1.7A2.5 2.5 0 0 0 7 21h10a2.5 2.5 0 0 0 2.5-2.5v-1.7"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
  'shield-check': '<path d="M12 3.3 5.2 5.9v5.5c0 4.2 2.8 7.2 6.8 8.8 4-1.6 6.8-4.6 6.8-8.8V5.9L12 3.3Z"/><path d="M9 12.1l2.1 2.1 4-4.3"/>',
  smartphone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.9"/><path d="M10.3 18.3h3.4"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.2"/><circle cx="12" cy="7.7" r="1" fill="currentColor" stroke="none"/>',
  moon: '<path d="M20.2 14.4A8.4 8.4 0 0 1 9.6 3.8a8.4 8.4 0 1 0 10.6 10.6Z"/>',
  device: '<rect x="3" y="4.5" width="18" height="12.5" rx="3"/><path d="M8.5 20.5h7M12 17v3.5"/>',
  'arrow-left': '<path d="M19.5 12H5M10.5 6.5 5 12l5.5 5.5"/>',
  'arrow-up': '<path d="M12 19.5V5M6.5 10.5 12 5l5.5 5.5"/>',
  'arrow-down': '<path d="M12 4.5V19M6.5 13.5 12 19l5.5-5.5"/>',
  edit: '<path d="M4.2 19.8 4.9 16l10.6-10.6a2.2 2.2 0 0 1 3.1 3.1L8 19.1l-3.8.7Z"/><path d="M13.8 7.1l3.1 3.1"/>',
  repeat: '<path d="M17 2.8 20.2 6 17 9.2M4 11.2V9.6A3.6 3.6 0 0 1 7.6 6h12.6M7 21.2 3.8 18 7 14.8M20 12.8v1.6a3.6 3.6 0 0 1-3.6 3.6H3.8"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8.5 16.5v-4M13 16.5V7.5M17.5 16.5v-6.5"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.6"/><path d="M15.7 15.7 20.5 20.5"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="3.2"/><circle cx="8.7" cy="9.5" r="1.4"/><path d="M4.5 17.2 9 12.7l4 4 2.7-2.7 4.3 4.3"/>',
  wallet: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h10.8a2.7 2.7 0 0 1 2.7 2.7V9"/><rect x="4" y="8" width="16" height="11.5" rx="2.8"/><path d="M15.5 13.7h4.5"/><circle cx="16" cy="13.7" r="0.8" fill="currentColor" stroke="none"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',

  /* Categorias mensais */
  droplet: '<path d="M12 3.4c3.2 3.8 6.2 7.2 6.2 11a6.2 6.2 0 0 1-12.4 0c0-3.8 3-7.2 6.2-11Z"/><path d="M9.2 14.7a2.9 2.9 0 0 0 2.6 2.7"/>',
  bolt: '<path d="M13.3 2.8 5.7 13.4h5.7l-.8 7.8 7.7-10.8h-5.7l.7-7.6Z"/>',
  wifi: '<path d="M3.6 9.1a12.6 12.6 0 0 1 16.8 0M6.5 12.5a8.3 8.3 0 0 1 11 0M9.4 15.9a4.1 4.1 0 0 1 5.2 0"/><circle cx="12" cy="19" r="1.15" fill="currentColor" stroke="none"/>',
  phone: '<path d="M6.5 3.8h2.9l1.4 4-2 1.4a12.3 12.3 0 0 0 6 6l1.4-2 4 1.4v2.9a2 2 0 0 1-2.2 2C10.4 19.8 4.2 13.6 4.5 6a2 2 0 0 1 2-2.2Z"/>',
  key: '<circle cx="8" cy="15.8" r="4.1"/><path d="M11 12.8 19.5 4.3M16 8l2.6 2.6M13.5 10.5l2.1 2.1"/>',
  building: '<path d="M5 20.3V6a2.5 2.5 0 0 1 2.5-2.5h9A2.5 2.5 0 0 1 19 6v14.3M3.5 20.3h17"/><path d="M9 8h.01M12 8h.01M15 8h.01M9 11.6h.01M12 11.6h.01M15 11.6h.01M10 20.3v-3.5h4v3.5"/>',
  landmark: '<path d="M3.5 9.3 12 4l8.5 5.3M4.8 9.8h14.4M6.5 10v6.4M10.2 10v6.4M13.8 10v6.4M17.5 10v6.4M4 19.8h16M3 17.2h18"/>',
  shield: '<path d="M12 3.3 5.2 5.9v5.5c0 4.2 2.8 7.2 6.8 8.8 4-1.6 6.8-4.6 6.8-8.8V5.9L12 3.3Z"/>',
  play: '<rect x="3" y="5" width="18" height="14" rx="4"/><path d="M10.2 9.2 15 12l-4.8 2.8V9.2Z" fill="currentColor" stroke="none"/>',
  dumbbell: '<path d="M3.5 10v4M6.7 8.3v7.4M17.3 8.3v7.4M20.5 10v4M6.7 12h10.6"/>',
  dots: '<circle cx="6" cy="12" r="1.55" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.55" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.55" fill="currentColor" stroke="none"/>',

  /* Categorias diárias */
  utensils: '<path d="M4 11.5h16a8 8 0 0 1-16 0ZM13.8 17.8 15 20.7M10.2 17.8 9 20.7"/><path d="M8.8 7.5c-.9-1.2.8-2.2 0-3.6M12.6 7.5c-.9-1.2.8-2.2 0-3.6M16.4 7.5c-.9-1.2.8-2.2 0-3.6"/>',
  car: '<path d="M4.5 16.2v-3.9l1.8-4.2a2 2 0 0 1 1.9-1.3h7.6a2 2 0 0 1 1.9 1.3l1.8 4.2v3.9M4.6 12.3h14.8"/><circle cx="7.5" cy="16.4" r="1.7"/><circle cx="16.5" cy="16.4" r="1.7"/>',
  ticket: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h11A2.5 2.5 0 0 1 20 8.5v1.2a2.3 2.3 0 0 0 0 4.6v1.2a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 15.5v-1.2a2.3 2.3 0 0 0 0-4.6V8.5Z"/><path d="M14.8 8.3v.01M14.8 12v.01M14.8 15.7v.01" stroke-width="2.3"/>',
  bag: '<path d="M6.4 8.6h11.2l.9 9.8a2.2 2.2 0 0 1-2.2 2.4H7.7a2.2 2.2 0 0 1-2.2-2.4l.9-9.8Z"/><path d="M9 9V7.2a3 3 0 0 1 6 0V9"/>',
  heart: '<path d="M12 20.2S4.5 15.6 4.5 9.9A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.7c0 5.7-7.5 10.3-7.5 10.3Z"/>',
  pill: '<rect x="2.9" y="8.3" width="18.2" height="7.4" rx="3.7" transform="rotate(-45 12 12)"/><path d="M9.4 9.4l5.2 5.2"/>',
  gift: '<rect x="4" y="10.6" width="16" height="9.4" rx="2"/><rect x="3" y="7.4" width="18" height="3.2" rx="1.2"/><path d="M12 7.4v12.6M12 7.4C10.2 4 5.6 4.2 7.4 7.4M12 7.4c1.8-3.4 6.4-3.2 4.6 0"/>',
};

export function icon(name, { size = 24, className = '' } = {}) {
  const body = ICONS[name] ?? ICONS.dots;
  const classes = className ? `icon ${className}` : 'icon';
  return `<svg class="${classes}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

/** Marca do app: um "C" aberto com uma moeda-ponto. */
export function brandMark(size = 30) {
  return `<svg class="brand-mark" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" focusable="false"><rect width="40" height="40" rx="12.5" fill="var(--accent)"/><path d="M25.9 12.1a10.5 10.5 0 1 0 0 15.8" fill="none" stroke="var(--on-accent)" stroke-width="4.4" stroke-linecap="round"/><circle cx="29.2" cy="20" r="2.7" fill="var(--warm)"/></svg>`;
}

export function iconNames() {
  return Object.keys(ICONS);
}
