/**
 * WargameSettingsManifest.ts
 *
 * Wargame: forecasts from GeoCore's wargame service, played on the plan on the map (MS/Engines/Wargame). Off by
 * default; nothing of it loads until it is turned on. Z opens the board while it is on.
 */

import type { SettingDescriptor } from '../Support/SettingsWidget';

export const wargameSettingsManifest: SettingDescriptor[] = [
  {
    path: ['features', 'wargame'],
    label: 'Wargame',
    group: 'Engine',
    type: 'boolean',
    help: 'Master switch. When on, the Wargame board (Z) gathers a scenario from the plan on the map, the last Check my plan, the Ground Guide\'s approaches (when the guide is on) and the Aprc, sends it to the wargame service and lists the findings as they stream in. It never turns another tool on. With the service out of reach the board says so and nothing else changes.',
    keywords: ['wargame', 'forecast', 'runs', 'findings', 'decision', 'deadline', 'geocore', 'service'],
  },
  {
    path: ['wargame', 'serverUrl'],
    label: 'Service address',
    group: 'Service',
    type: 'string',
    help: 'Where the wargame service answers: "/wargame" through the dev server\'s proxy (WARGAME_URL, else http://localhost:8748), or the service\'s own address, such as http://host:8748/wargame (its cors_origins must then name this page).',
  },
  {
    path: ['wargame', 'apiKey'],
    label: 'API key',
    group: 'Service',
    type: 'string',
    advanced: true,
    help: 'Sent as X-API-Key. Needed when the service has auth.api_keys set (always when it listens beyond this computer).',
  },
  {
    path: ['wargame', 'runs'],
    label: 'Runs',
    group: 'Runs',
    type: 'enum',
    options: [
      { value: 'auto', label: 'Auto (until the findings are steady)' },
      { value: '1', label: '1 (book rates, no odds)' },
      { value: '100', label: '100' },
      { value: '1000', label: '1,000' },
    ],
    help: 'How many times the scenario is played. Run 0, at book rates, comes first and is shown at once; then the sampled runs, with the findings replaced at each checkpoint. Auto stops when they are steady. The Start view also takes any number typed in.',
  },
  {
    path: ['wargame', 'maxRuns'],
    label: 'Most runs for Auto',
    group: 'Runs',
    type: 'number',
    min: 1,
    max: 100000,
    step: 100,
    help: 'Auto stops here if the findings are not steady before. The service caps it at its own max_runs.',
  },
  {
    path: ['wargame', 'seed'],
    label: 'Seed',
    group: 'Runs',
    type: 'number',
    step: 1,
    advanced: true,
    help: 'The same scenario and seed give the same findings, byte for byte. Change it to see the spread of the dice.',
  },
  {
    path: ['wargame', 'hLocal'],
    label: 'H (HH:MM, local)',
    group: 'Clock',
    type: 'string',
    help: 'H when the Aprc gives none (the Aprc\'s H wins when it is on). Times on the board are hours from H, with the local time beside.',
  },
  {
    path: ['wargame', 'dDay'],
    label: 'D Day (YYYY-MM-DD)',
    group: 'Clock',
    type: 'string',
    help: 'D Day when the Aprc gives none; empty takes this month.',
  },
  {
    path: ['wargame', 'utcOffsetH'],
    label: 'Time zone (hours from UTC)',
    group: 'Clock',
    type: 'number',
    min: -12,
    max: 14,
    step: 0.5,
    help: 'The scenario\'s own zone (5 = PKT). The service never uses the zone of the machine it runs on.',
  },
  {
    path: ['wargame', 'ground'],
    label: 'Ground',
    group: 'Conditions',
    type: 'enum',
    options: [
      { value: 'dry', label: 'Dry' },
      { value: 'wet', label: 'After rain' },
      { value: 'odds', label: 'By the odds (needs the chance of wet ground)' },
    ],
    help: 'The going the runs assume. "By the odds" needs pWet: the bundle holds monthly normals, not the days it rains.',
  },
  {
    path: ['wargame', 'visibility'],
    label: 'Visibility',
    group: 'Conditions',
    type: 'enum',
    options: [
      { value: 'odds', label: 'By the month\'s odds' },
      { value: 'clear', label: 'Clear' },
      { value: 'haze', label: 'Haze' },
      { value: 'fog', label: 'Fog' },
    ],
    help: 'Fog, haze or clear for every run, or drawn per run from the bundle\'s visibility grid for the month.',
  },
  {
    path: ['wargame', 'streamWaitMs'],
    label: 'Fall back to polling after (ms)',
    group: 'Service',
    type: 'number',
    min: 500,
    max: 120000,
    step: 500,
    advanced: true,
    help: 'When no stream event arrives within this (a proxy that buffers), the board polls the run instead.',
  },
];
