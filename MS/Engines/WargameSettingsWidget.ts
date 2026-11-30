/**
 * WargameSettingsWidget.ts
 *
 * Floating settings widget for the Wargame board. Registers with the Ctrl+K palette and the Settings menu; the
 * top-bar gear opens it too. Loading this file loads none of the Wargame engine.
 */

import { mountSettingsWidget, type SettingsWidgetHandle } from '../Support/SettingsWidget';
import CommandPalette from '../Support/CommandPalette';
import { wargameSettingsManifest } from './WargameSettingsManifest';

export function openWargameSettings(opts: { anchor?: { x?: number; y?: number } } = {}): SettingsWidgetHandle {
  return mountSettingsWidget({ id: 'wargame-settings', title: 'Wargame', icon: '♟', manifest: wargameSettingsManifest, anchor: opts.anchor });
}

if (typeof window !== 'undefined') {
  (window as any).openWargameSettings = openWargameSettings;
}

CommandPalette.registerWidget({
  id: 'wargame',
  label: 'Wargame (forecasts)',
  category: 'Engines',
  icon: 'layers',
  hint: 'Forecasts from the wargame service on the plan on the map: decide-by times, gates, findings as they stream in. Z opens the board.',
  keywords: ['wargame', 'forecast', 'runs', 'findings', 'geocore'],
  opener: () => openWargameSettings(),
});

export default openWargameSettings;
