import { PLAYER_COLORS, sanitizeColorIndex, sanitizeName } from '@shared/protocol';

export interface Profile {
  name: string;
  colorIndex: number;
}

const KEY = 'wickfall.profile.v1';

export function loadProfile(): Profile {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Profile> | null;
    if (raw) return { name: sanitizeName(raw.name), colorIndex: sanitizeColorIndex(raw.colorIndex) };
  } catch {
    // fall through to a fresh profile
  }
  return { name: '', colorIndex: Math.floor(Math.random() * PLAYER_COLORS.length) };
}

export function saveProfile(profile: Profile): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(profile));
  } catch {
    // storage blocked: profile just won't persist
  }
}

export function colorCss(index: number): string {
  return `#${(PLAYER_COLORS[index] ?? PLAYER_COLORS[0]).toString(16).padStart(6, '0')}`;
}
