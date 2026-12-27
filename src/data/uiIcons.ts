import { BuildUiCategory } from '../core/types';

// Bespoke medieval heraldic crest for Home Screen (replaces lone castle emoji)
export const SVG_HOME_CREST = `<svg class="home-crest-svg" viewBox="0 0 88 88" aria-hidden="true">
  <defs>
    <linearGradient id="crest-gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fde68a"/>
      <stop offset="55%" stop-color="#eab308"/>
      <stop offset="100%" stop-color="#a16207"/>
    </linearGradient>
    <linearGradient id="crest-shield" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#5c2419"/>
      <stop offset="100%" stop-color="#2c120d"/>
    </linearGradient>
    <linearGradient id="crest-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#385b80"/>
      <stop offset="100%" stop-color="#1e3148"/>
    </linearGradient>
  </defs>
  <!-- Crossed knight swords behind shield -->
  <path d="M16 18 L72 74 M72 18 L16 74" stroke="#cbd5e1" stroke-width="4" stroke-linecap="round"/>
  <path d="M16 18 L72 74 M72 18 L16 74" stroke="#f8fafc" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M14 26 L26 14 M74 26 L62 14" stroke="url(#crest-gold)" stroke-width="3.2" stroke-linecap="round"/>
  <!-- Royal heraldic shield -->
  <path d="M44 10 L71 19 V44 C71 61 59 73 44 80 C29 73 17 61 17 44 V19 Z" fill="url(#crest-shield)" stroke="url(#crest-gold)" stroke-width="3.2"/>
  <path d="M44 15 L66 22.5 V43.5 C66 57.5 56 67.5 44 73.5 C32 67.5 22 57.5 22 43.5 V22.5 Z" fill="url(#crest-sky)" stroke="#b45309" stroke-width="1.2"/>
  <!-- Golden rising sun & rolling meadow -->
  <circle cx="44" cy="36" r="11" fill="#fde047" opacity="0.28"/>
  <path d="M23 55 Q44 48 65 55 L63 61 C57 67 51 71 44 73 C37 71 31 67 25 61 Z" fill="#4d7c0f"/>
  <!-- Medieval stone citadel keep -->
  <rect x="33" y="34" width="22" height="23" fill="#cbd5e1" stroke="#1e293b" stroke-width="1.4"/>
  <rect x="27" y="40" width="9" height="17" fill="#94a3b8" stroke="#1e293b" stroke-width="1.3"/>
  <rect x="52" y="40" width="9" height="17" fill="#94a3b8" stroke="#1e293b" stroke-width="1.3"/>
  <!-- Battlements -->
  <path d="M33 34 V30 H37 V34 H41 V30 H47 V34 H51 V30 H55 V34" fill="#e2e8f0" stroke="#1e293b" stroke-width="1.2"/>
  <!-- Crimson conical roofs & pennants -->
  <polygon points="26,40 31.5,31 37,40" fill="#b91c1c" stroke="#450a0a" stroke-width="1.1"/>
  <polygon points="51,40 56.5,31 62,40" fill="#b91c1c" stroke="#450a0a" stroke-width="1.1"/>
  <path d="M44 30 V20" stroke="#78350f" stroke-width="1.6"/>
  <polygon points="44,20 54,23 44,26" fill="#dc2626" stroke="#fde047" stroke-width="0.9"/>
  <!-- Arched portcullis gate & warm lit windows -->
  <path d="M40 57 V49 A4 4 0 0 1 48 49 V57 Z" fill="#451a03" stroke="#1e293b" stroke-width="1.2"/>
  <rect x="37" y="38" width="4" height="5" rx="1" fill="#fde047" stroke="#451a03" stroke-width="0.9"/>
  <rect x="47" y="38" width="4" height="5" rx="1" fill="#fde047" stroke="#451a03" stroke-width="0.9"/>
  <!-- Top golden crown accent -->
  <path d="M34 11 L37 5 L41 9 L44 4 L47 9 L51 5 L54 11 Z" fill="url(#crest-gold)" stroke="#713f12" stroke-width="1.1"/>
</svg>`;

// Top HUD & Control Medieval Brass/Painted SVG Icons (16x16)
export const SVG_UI_GOLD = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8.5" r="5.8" fill="#eab308" stroke="#713f12" stroke-width="1.2"/><circle cx="8" cy="8.5" r="3.8" fill="#fde047" stroke="#b45309" stroke-width="0.8"/><path d="M6.3 9.5L7 6.8l1 1.2 1-1.2.7 2.7z" fill="#92400e"/></svg>`;
export const SVG_UI_POP = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.2" r="2.8" fill="#fde68a" stroke="#5c381c" stroke-width="1.1"/><path d="M3.2 13.8c.4-3 2.2-4.6 4.8-4.6s4.4 1.6 4.8 4.6z" fill="#3b82f6" stroke="#1e3a8a" stroke-width="1.1"/></svg>`;
export const SVG_UI_CARRIER = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="4" width="11" height="9" rx="1.2" fill="#c4935a" stroke="#451a03" stroke-width="1.2"/><path d="M2.5 7.5h11M8 4v9" stroke="#5c381c" stroke-width="1.1"/></svg>`;
export const SVG_UI_HAPPY = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.8" fill="#facc15" stroke="#854d0e" stroke-width="1.2"/><circle cx="6" cy="6.8" r="0.9" fill="#451a03"/><circle cx="10" cy="6.8" r="0.9" fill="#451a03"/><path d="M5.4 9.8c.8 1.3 4.4 1.3 5.2 0" fill="none" stroke="#451a03" stroke-width="1.3" stroke-linecap="round"/></svg>`;
export const SVG_UI_DEFENSE = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8L13.2 4v4.4c0 3.3-2.2 5.4-5.2 6.4-3-1-5.2-3.1-5.2-6.4V4L8 1.8z" fill="#64748b" stroke="#0f172a" stroke-width="1.2"/><path d="M8 3.2v10.2" stroke="#cbd5e1" stroke-width="1.1"/><path d="M4.5 6.8h7" stroke="#facc15" stroke-width="1.6"/></svg>`;
export const SVG_UI_ALARM = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2c-2.6 0-4.2 1.8-4.2 4.6v3L2.5 11.5h11l-1.3-1.7v-3C12.2 4 10.6 2.2 8 2.2z" fill="#eab308" stroke="#713f12" stroke-width="1.2"/><circle cx="8" cy="13" r="1.4" fill="#92400e"/></svg>`;
export const SVG_UI_TRADE = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 10.5V6c0-1.6 1.5-2.8 4-2.8h3c2.5 0 4 1.2 4 2.8v4.5z" fill="#fef3c7" stroke="#5c381c" stroke-width="1.1"/><rect x="2" y="9.2" width="12" height="2.4" rx="0.6" fill="#92400e" stroke="#451a03" stroke-width="1"/><circle cx="4.8" cy="12.5" r="1.7" fill="#d97706" stroke="#451a03" stroke-width="1"/><circle cx="11.2" cy="12.5" r="1.7" fill="#d97706" stroke="#451a03" stroke-width="1"/></svg>`;
export const SVG_UI_SETTINGS = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="2.4" fill="none" stroke="#fde68a" stroke-width="1.8"/><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6l1.4 1.4M11 11l1.4 1.4M12.4 3.6L11 5M5 11l-1.4 1.4" stroke="#eab308" stroke-width="1.8" stroke-linecap="round"/></svg>`;
export const SVG_UI_CATALOG = `<svg class="ui-svg ui-svg-lg" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11L12 4l9 7v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9z" fill="#d97706" stroke="#451a03" stroke-width="1.6"/><polygon points="2,11.5 12,3 22,11.5 19.5,12.5 12,6.2 4.5,12.5" fill="#b91c1c" stroke="#450a0a" stroke-width="1.2"/><rect x="9.5" y="13" width="5" height="8" fill="#5c381c" stroke="#29170b" stroke-width="1.2"/><rect x="5.5" y="13" width="2.8" height="3" fill="#fde047" stroke="#451a03" stroke-width="1"/><rect x="15.7" y="13" width="2.8" height="3" fill="#fde047" stroke="#451a03" stroke-width="1"/></svg>`;
export const SVG_UI_DEMOLISH = `<svg class="ui-svg ui-svg-lg" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19L15 9" stroke="#92400e" stroke-width="3.2" stroke-linecap="round"/><path d="M11.5 5.5l4-2.5 5.5 5.5-3 3-5-3.5-1.5-2.5z" fill="#cbd5e1" stroke="#1e293b" stroke-width="1.5"/><path d="M4 17l3 3" stroke="#f87171" stroke-width="1.5" stroke-linecap="round"/></svg>`;
export const SVG_UI_SCROLL = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2.5" width="10" height="11" rx="1.5" fill="#f3e5c0" stroke="#78350f" stroke-width="1.2"/><path d="M5.5 5.8h5M5.5 8.2h5M5.5 10.6h3.5" stroke="#92400e" stroke-width="1.1" stroke-linecap="round"/></svg>`;
export const SVG_UI_HOTSPOT = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><polygon points="8,2 14.5,13.5 1.5,13.5" fill="#f59e0b" stroke="#78350f" stroke-width="1.2"/><path d="M8 6v3.5" stroke="#29170b" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="11.5" r="0.9" fill="#29170b"/></svg>`;
export const SVG_UI_MINIMAP = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><polygon points="2,4 6,2.5 10,4 14,2.5 14,12 10,13.5 6,12 2,13.5" fill="#d9c08c" stroke="#5c381c" stroke-width="1.1"/><path d="M6 2.5V12M10 4v9.5" stroke="#78350f" stroke-width="0.9"/><circle cx="8" cy="7.5" r="1.4" fill="#dc2626"/></svg>`;
export const SVG_UI_CENTER = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="4.5" fill="none" stroke="#fde68a" stroke-width="1.4"/><circle cx="8" cy="8" r="1.5" fill="#facc15"/><path d="M8 1.5v2.2M8 12.3v2.2M1.5 8h2.2M12.3 8h2.2" stroke="#fde68a" stroke-width="1.4" stroke-linecap="round"/></svg>`;
export const SVG_UI_CASTLE = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 14V6h2.2V4.2h1.8V6h3V4.2h1.8V6h2.2v8z" fill="#cbd5e1" stroke="#1e293b" stroke-width="1.1"/><path d="M6.4 14v-3.4a1.6 1.6 0 0 1 3.2 0V14z" fill="#5c381c"/><path d="M8 4.2V1.8l3 .9-3 .9" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.7"/></svg>`;
export const SVG_UI_DICE = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.2" y="2.2" width="11.6" height="11.6" rx="2.2" fill="#f5ecd7" stroke="#5c381c" stroke-width="1.2"/><circle cx="5.4" cy="5.4" r="1.1" fill="#451a03"/><circle cx="10.6" cy="5.4" r="1.1" fill="#451a03"/><circle cx="8" cy="8" r="1.1" fill="#451a03"/><circle cx="5.4" cy="10.6" r="1.1" fill="#451a03"/><circle cx="10.6" cy="10.6" r="1.1" fill="#451a03"/></svg>`;
export const SVG_UI_SWORD = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13l9.2-9.2 1.2-.2-.2 1.2L4 14z" fill="#cbd5e1" stroke="#1e293b" stroke-width="1"/><path d="M13 13L3.8 3.8l-1.2-.2.2 1.2L12 14z" fill="#e2e8f0" stroke="#1e293b" stroke-width="1"/><path d="M4.2 10.6l2.4 2.4M11.8 10.6l-2.4 2.4" stroke="#eab308" stroke-width="1.5" stroke-linecap="round"/></svg>`;
export const SVG_UI_DOVE = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 9.5c2.2-3.5 5.4-4.8 9.2-4.2-1 1.6-1 3.2-2.2 4.6-1.4 1.6-3.8 2.1-6.5 1.7l-.5-2.1z" fill="#f8fafc" stroke="#334155" stroke-width="1"/><path d="M5.5 7.4C4.2 5.2 4.6 3.3 6.2 2.5c1.1 1.6 2 2.8 3.2 3.4" fill="#e2e8f0" stroke="#334155" stroke-width="0.9"/><path d="M11.7 5.3l2-.5-1.5 1.4" fill="#eab308"/><path d="M11.5 6.8c1 .7 1.7 1.2 2.4 1.2" stroke="#16a34a" stroke-width="1.1" stroke-linecap="round"/></svg>`;
export const SVG_UI_SAVE = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.2" y="2.2" width="11.6" height="11.6" rx="1.6" fill="#92400e" stroke="#451a03" stroke-width="1.2"/><rect x="4.5" y="2.2" width="7" height="4.2" fill="#f3e5c0" stroke="#5c381c" stroke-width="0.9"/><rect x="4.2" y="8.4" width="7.6" height="5.4" rx="0.6" fill="#eab308" stroke="#713f12" stroke-width="0.9"/></svg>`;
export const SVG_UI_HELP = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="#4f46e5" stroke="#1e1b4b" stroke-width="1.2"/><path d="M6.2 6.2a1.9 1.9 0 0 1 3.7.5c0 1.2-1.8 1.4-1.8 2.5" fill="none" stroke="#fef08a" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="11.8" r="1" fill="#fef08a"/></svg>`;
export const SVG_UI_REFRESH = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M12.8 8a4.8 4.8 0 1 1-1.3-3.3" fill="none" stroke="#fde68a" stroke-width="1.6" stroke-linecap="round"/><polygon points="12.6,2.3 13.5,5.8 10,5.2" fill="#fde68a"/></svg>`;
export const SVG_UI_STAR = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><polygon points="8,1.5 9.8,5.8 14.4,6.2 10.9,9.2 12,13.8 8,11.3 4,13.8 5.1,9.2 1.6,6.2 6.2,5.8" fill="#facc15" stroke="#854d0e" stroke-width="1"/></svg>`;
export const SVG_UI_CLOUD = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.2 12.2h8a2.5 2.5 0 0 0 .3-5A3.6 3.6 0 0 0 5.6 6a2.8 2.8 0 0 0-1.4 6.2z" fill="#e0f2fe" stroke="#0369a1" stroke-width="1.1"/></svg>`;
export const SVG_UI_LEAF = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13C3 6.8 6.8 3 13 3c0 6.2-3.8 10-10 10z" fill="#4ade80" stroke="#166534" stroke-width="1.1"/><path d="M3.5 12.5L11.5 4.5" stroke="#14532d" stroke-width="1.1" stroke-linecap="round"/></svg>`;
export const SVG_UI_SCALE = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v10.5M5 13h6M3.5 5.2h9" stroke="#eab308" stroke-width="1.3" stroke-linecap="round"/><path d="M3.5 5.2L2 9h3zm9 0L11 9h3z" fill="#fde047" stroke="#854d0e" stroke-width="0.9"/></svg>`;
export const SVG_UI_SKULL = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2c3 0 5 2 5 4.8 0 1.6-.7 2.8-1.8 3.5V13H4.8v-2.5C3.7 9.8 3 8.6 3 7c0-2.8 2-4.8 5-4.8z" fill="#e2e8f0" stroke="#334155" stroke-width="1.1"/><circle cx="6.2" cy="7.2" r="1.2" fill="#1e293b"/><circle cx="9.8" cy="7.2" r="1.2" fill="#1e293b"/><path d="M6.8 11.2v1.8M9.2 11.2v1.8" stroke="#334155" stroke-width="1"/></svg>`;
export const SVG_UI_TREE = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><rect x="6.9" y="10.2" width="2.2" height="3.8" fill="#78350f"/><polygon points="8,1.8 13,8.5 3,8.5" fill="#22c55e" stroke="#14532d" stroke-width="1"/><polygon points="8,5 13.6,11.2 2.4,11.2" fill="#16a34a" stroke="#14532d" stroke-width="1"/></svg>`;
export const SVG_UI_WHEAT = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 13.5L12 3.5" stroke="#92400e" stroke-width="1.4"/><ellipse cx="10.2" cy="5.2" rx="1.8" ry="1" transform="rotate(-35 10.2 5.2)" fill="#facc15"/><ellipse cx="8" cy="7.8" rx="1.8" ry="1" transform="rotate(-35 8 7.8)" fill="#fde047"/><ellipse cx="10.8" cy="8.5" rx="1.8" ry="1" transform="rotate(35 10.8 8.5)" fill="#eab308"/></svg>`;
export const SVG_UI_ISLAND = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.8 12.2c2-.8 4.2-.8 6.2 0s4.2.8 6.2 0v1.8H1.8z" fill="#38bdf8"/><path d="M3.5 11.6c1.4-2.5 7.6-2.5 9 0z" fill="#eab308" stroke="#854d0e" stroke-width="0.9"/><path d="M8 9.6V5.5" stroke="#78350f" stroke-width="1.4"/><path d="M8 5.5c-1.8-.8-3-.3-3.6.8M8 5.5c1.8-.8 3-.3 3.6.8M8 5.5c-.4-1.5.5-2.6 1.8-2.8" fill="none" stroke="#16a34a" stroke-width="1.3" stroke-linecap="round"/></svg>`;
export const SVG_UI_MOUNTAIN = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><polygon points="1.5,13.5 6.8,3.2 12.2,13.5" fill="#94a3b8" stroke="#1e293b" stroke-width="1.1"/><polygon points="7.5,13.5 11.2,6.2 14.8,13.5" fill="#64748b" stroke="#1e293b" stroke-width="1.1"/><polygon points="6.8,3.2 8.4,6.4 5.2,6.4" fill="#f8fafc"/></svg>`;
export const SVG_UI_CRAG = `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><polygon points="1.5,13.5 5.6,4.4 9.5,13.5" fill="#78716c" stroke="#292524" stroke-width="1.1"/><polygon points="6.5,13.5 10.6,2.8 14.8,13.5" fill="#57534e" stroke="#292524" stroke-width="1.1"/><polygon points="10.6,2.8 12.1,6.2 9.1,6.2" fill="#e7e5e4"/><circle cx="7.8" cy="11.2" r="1.2" fill="#f59e0b"/></svg>`;

// Hand-drawn medieval category icons for all 9 Build Catalog tabs
export const BUILD_CAT_SVGS: Record<BuildUiCategory, string> = {
  road_infra: `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><polygon points="8,2 14.5,8 8,14 1.5,8" fill="#a8a29e" stroke="#334155" stroke-width="1.2"/><path d="M4.5 6.5l7 3M11.5 6.5l-7 3" stroke="#e2e8f0" stroke-width="1"/></svg>`,
  living: `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><polygon points="8,2 14,7 14,14 2,14 2,7" fill="#ebd9b7" stroke="#451a03" stroke-width="1.1"/><polygon points="1,7.5 8,1.5 15,7.5" fill="#c2410c" stroke="#451a03" stroke-width="1"/><rect x="6.5" y="9.5" width="3" height="4.5" fill="#6b3e1b"/></svg>`,
  gather: SVG_UI_WHEAT,
  mining: `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13L11.5 4.5" stroke="#78350f" stroke-width="1.8" stroke-linecap="round"/><path d="M7.5 2.5c2.6 0 5 1.4 6 4.2l-2.2 1c-.8-1.8-2.3-2.9-4.1-3z" fill="#94a3b8" stroke="#1e293b" stroke-width="1"/></svg>`,
  food_drink: `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 10.5C2 6.8 4.8 4.5 8 4.5s6 2.3 6 6c0 1.4-1 2-2.5 2h-7C3 12.5 2 11.9 2 10.5z" fill="#d97706" stroke="#451a03" stroke-width="1.2"/><path d="M5 6.8l1.2 2M8 6.2l1 2.2M10.8 7l.8 1.6" stroke="#fef3c7" stroke-width="1"/></svg>`,
  craft_war: `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 12h11v2h-11z" fill="#475569" stroke="#0f172a" stroke-width="1"/><path d="M3 6.5h10l-1.5 3.5h-7L3 6.5z" fill="#94a3b8" stroke="#0f172a" stroke-width="1.1"/><path d="M6.5 10h3v2h-3z" fill="#64748b"/></svg>`,
  defense: SVG_UI_DEFENSE,
  decor: `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="10.5" width="10" height="3" rx="1" fill="#94a3b8" stroke="#334155" stroke-width="1"/><path d="M8 10.5V5.5" stroke="#38bdf8" stroke-width="1.8"/><path d="M8 5.5C6 4 4.5 5 4.2 7.2M8 5.5c2-1.5 3.5-.5 3.8 1.7" fill="none" stroke="#bae6fd" stroke-width="1.3" stroke-linecap="round"/></svg>`,
  commerce_fest: `<svg class="ui-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 7l1.5-4h9L14 7H2z" fill="#dc2626" stroke="#450a0a" stroke-width="1"/><path d="M5 3l-.5 4M8 3v4M11 3l.5 4" stroke="#fef3c7" stroke-width="1.3"/><rect x="3" y="7" width="10" height="6.5" fill="#d9c08c" stroke="#5c381c" stroke-width="1.1"/><rect x="6.5" y="9" width="3" height="4.5" fill="#78350f"/></svg>`,
};
