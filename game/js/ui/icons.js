const wrap = (inner, extra = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" ${extra}>${inner}</svg>`;

export const ICONS = {
  glucose: wrap('<path d="M12 3l6 3.5v7L12 17l-6-3.5v-7L12 3z"/><circle cx="12" cy="10" r="2.1"/>'),
  oxygen: wrap('<circle cx="8.5" cy="9" r="3.4"/><circle cx="16" cy="14.5" r="3"/><path d="M11 11.4l2.4 1.4"/>'),
  atp: wrap('<path d="M13 3L6 13h4.5L10 21l7-10h-4.6L13 3z"/>'),
  glycogen: wrap('<rect x="4" y="5" width="16" height="3.4" rx="1.4"/><rect x="4" y="10.3" width="16" height="3.4" rx="1.4"/><rect x="4" y="15.6" width="16" height="3.4" rx="1.4"/>'),
  lactate: wrap('<path d="M12 3.5c3.2 4.2 5.6 6.9 5.6 9.7A5.6 5.6 0 016.4 13.2c0-2.8 2.4-5.5 5.6-9.7z"/><path d="M9.4 13.4a2.6 2.6 0 002.6 2.6"/>'),
  protein: wrap('<path d="M6 17c0-3 2-3.4 4-3.4s4 .4 4 3.4"/><circle cx="8.4" cy="7.4" r="2.6"/><circle cx="16.6" cy="9" r="2.2"/>'),
  lipids: wrap('<path d="M9 5.5c2.6 3.4 4.4 5.6 4.4 7.8A4.4 4.4 0 019 17.7a4.4 4.4 0 01-4.4-4.4C4.6 11.1 6.4 8.9 9 5.5z"/><path d="M14.5 12.5h5.5"/>'),
  mito: wrap('<ellipse cx="12" cy="12" rx="8.4" ry="5.6"/><path d="M7 12.6l2.2-2.6 2 3.4 2-3.4 2 3.4 1.8-2.4"/>'),
  muscle: wrap('<path d="M4 8l6 4-6 4"/><path d="M12 8l6 4-6 4"/>'),
  ketone: wrap('<path d="M12 3.6c3.6 4 5 6.2 5 8.7a5 5 0 01-10 0c0-2.5 1.4-4.7 5-8.7z"/><path d="M12 20.5v-2"/>'),
  ferment: wrap('<path d="M7 4h10l-1.2 7H8.2L7 4z"/><path d="M9 11v6.4A2.6 2.6 0 0011.6 20h.8a2.6 2.6 0 002.6-2.6V11"/><path d="M9.4 15h5.2"/>'),
  depot: wrap('<path d="M6.5 9.5a2.5 2.5 0 015 0V19h-5V9.5z"/><path d="M12.5 7.5a2.5 2.5 0 015 0V19h-5"/><path d="M4.5 19h15"/>'),
  silo: wrap('<path d="M8 8.4a4 4 0 018 0V19a2 2 0 01-2 2h-4a2 2 0 01-2-2V8.4z"/><path d="M8 12h8M8 16h8"/><path d="M4 21h16"/>'),
  gate: wrap('<path d="M5 20V9a7 7 0 0114 0v11"/><path d="M9 20v-9a3 3 0 016 0v9"/><path d="M3 20h18"/>'),
  pipe: wrap('<path d="M4 12h5.5a2.5 2.5 0 012.5 2.5V20"/><path d="M20 12h-5.5A2.5 2.5 0 0112 9.5V4"/><circle cx="12" cy="12" r="1"/>'),
  conduit: wrap('<path d="M3 9h7a3 3 0 013 3v3"/><path d="M3 15h7a3 3 0 003-3v-3"/><path d="M16 15h5M16 9h5"/>'),
  pump: wrap('<circle cx="11" cy="12" r="6.4"/><path d="M13.6 8.6L16 12l-2.4 3.4"/><path d="M19 4l2.2 2.2M21.2 4L19 6.2"/>'),
  vent: wrap('<circle cx="12" cy="12" r="4"/><path d="M12 3.2c2.4 2.4 2.4 4.6 0 7M12 20.8c-2.4-2.4-2.4-4.6 0-7"/><path d="M3.4 12c2.4-2.4 4.6-2.4 7 0M20.6 12c-2.4 2.4-4.6 2.4-7 0"/>'),
  tap: wrap('<path d="M5 4h14l-4.4 7v7.2a2 2 0 01-2 2H9.4a2 2 0 01-2-2V11L5 4z"/><path d="M9.4 13h5.2"/>'),
  sluice: wrap('<path d="M4 6h16v4H4z"/><path d="M9 10v4.5a3 3 0 006 0V10"/><path d="M12 18v3M9.4 19.4L12 22l2.6-2.6"/>'),
  habitat: wrap('<path d="M3.6 19a8.4 8.4 0 0116.8 0"/><path d="M8 19v-4.2a4 4 0 018 0V19"/><path d="M2.4 19h19.2"/>'),
  stem: wrap('<circle cx="12" cy="12" r="7.4"/><path d="M12 6.4v11.2"/><circle cx="12" cy="12" r="2.6"/>'),
  sensor: wrap('<path d="M9 21h6M10 21V9h4v12"/><path d="M8 9a5 5 0 018 0"/><path d="M5.6 6.2a8.8 8.8 0 0112.8 0"/><circle cx="12" cy="6" r="1.2"/>'),
  repair: wrap('<path d="M12 4v6M12 14v6M4 12h6M14 12h6"/><circle cx="12" cy="12" r="8"/>'),
  immune: wrap('<path d="M12 3.4l7 2.8v5.4c0 4-3 7.4-7 8.8-4-1.4-7-4.8-7-8.8V6.2l7-2.8z"/><path d="M9 12l2 2 4-4"/>'),
  citadel: wrap('<path d="M4 20V9h3V6h2v3h2V6h2v3h2V6h2v3h3v11"/><path d="M9 20v-4h6v4"/><path d="M2 20h20"/>'),
  day: wrap('<circle cx="12" cy="12" r="4"/><path d="M12 2v2.4M12 19.6V22M2 12h2.4M19.6 12H22M5 5l1.7 1.7M17.3 17.3L19 19M19 5l-1.7 1.7M6.7 17.3L5 19"/>'),
  crisis: wrap('<path d="M12 3l9 16H3L12 3z"/><path d="M12 9v4.5M12 16.4v.2"/>'),
  research: wrap('<path d="M9 3h6M10 3v5.5L5.6 18a2 2 0 001.7 3h9.4a2 2 0 001.7-3L14 8.5V3"/><path d="M7.6 15h8.8"/>'),
  pop: wrap('<circle cx="9" cy="8" r="3"/><path d="M3.5 20a5.5 5.5 0 0111 0"/><circle cx="17" cy="10" r="2.4"/><path d="M15 20a4.4 4.4 0 016.4-3.9"/>'),
};

export function icon(name, cls = '') {
  const svg = ICONS[name] || ICONS.glucose;
  return svg.replace('<svg ', `<svg class="${cls}" aria-hidden="true" `);
}
