import { RESOURCES } from '../simulation/ResourceDef';
import {
  SVG_HOME_CREST,
  SVG_UI_ALARM,
  SVG_UI_CARRIER,
  SVG_UI_CENTER,
  SVG_UI_DEFENSE,
  SVG_UI_GOLD,
  SVG_UI_HAPPY,
  SVG_UI_HOTSPOT,
  SVG_UI_MINIMAP,
  SVG_UI_POP,
  SVG_UI_SCROLL,
  SVG_UI_SETTINGS,
  SVG_UI_TRADE,
} from '../data/uiIcons';

/**
 * Mounts unified handcrafted medieval SVG icons across the home crest,
 * top resource bar, action buttons, message bar, and right minimap dock.
 */
export function mountHudMedievalIcons(): void {
  const mounts: Array<[string, string]> = [
    ['home-emblem', SVG_HOME_CREST],
    ['icon-gold', SVG_UI_GOLD],
    ['icon-pop', SVG_UI_POP],
    ['icon-happy', SVG_UI_HAPPY],
    ['icon-log', RESOURCES.log.htmlIcon],
    ['icon-plank', RESOURCES.plank.htmlIcon],
    ['icon-stone', RESOURCES.stone.htmlIcon],
    ['icon-food', RESOURCES.wheat.htmlIcon],
    ['icon-more-res', SVG_UI_CARRIER],
    ['btn-defense', SVG_UI_DEFENSE],
    ['btn-alarm', SVG_UI_ALARM],
    ['btn-trade', SVG_UI_TRADE],
    ['btn-settings', SVG_UI_SETTINGS],
    ['msg-bar-icon', SVG_UI_SCROLL],
    ['icon-hotspot', SVG_UI_HOTSPOT],
    ['icon-minimap', SVG_UI_MINIMAP],
    ['btn-center', SVG_UI_CENTER],
  ];
  for (const [id, svg] of mounts) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = svg;
  }
}
