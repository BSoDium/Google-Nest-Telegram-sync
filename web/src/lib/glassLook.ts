import type { GlassOptics } from '@/components/liquid-glass/glass-layer';

// The kit's rim light, inner shading and mirroring each draw a band of their own beside the hairline, so one edge reads as several. The hairline alone is what Apple shows.
export const CLEAR_OPTICS: GlassOptics = {
  light: 0,
  rim: 0,
  fresnel: 0,
  inner: 0,
  reflection: 0,
  caustic: 0,
  mirror: 0,
  dispersion: 0,
  // Light that follows the cursor redraws every pill on every mouse move, anywhere on the page.
  cursorLight: false,
  shadow: 0.4,
  shadowSoftness: 1.3,
  shadowOffset: 0.6,
  shadowFlush: true,
  borderColor: '#000000',
  borderAlpha: 0.09,
  borderWidth: 0.75,
};
export const CLEAR_DARK = { tint: 0.7, tintColor: '#1c1c1e', borderColor: '#ffffff', borderAlpha: 0.2 };

// On a card, the grey behind it would make it duller than the fields beside it. In a window of glass, the page beneath would even show through as text.
export const CONTROL_GLASS: { tint: number; blur: number; optics: GlassOptics } = {
  tint: 1,
  blur: 0,
  optics: { ...CLEAR_OPTICS, refraction: 0, dark: { ...CLEAR_DARK, tint: 1 } },
};

// Text lies on it, so the page behind is only a hint: bent or saturated, it shows as streaks and blobs of colour.
export const PANEL_GLASS: { tint: number; blur: number; optics: GlassOptics } = {
  tint: 0.88,
  blur: 16,
  optics: { ...CLEAR_OPTICS, refraction: 0, dark: { ...CLEAR_DARK, tint: 0.9 } },
};

// The dialog's glass has no off switch, so there it is covered by its own tint.
export const SOLID_PANEL_GLASS: typeof PANEL_GLASS = {
  tint: 1,
  blur: 0,
  optics: { ...PANEL_GLASS.optics, dark: { ...CLEAR_DARK, tint: 1 } },
};

// The kit's own tint lets text beneath a toast or a dialog run into the text on it.
export const OVERLAY_TINT = 0.78;
// Over a window of glass, a dialog pictures the page beneath both. That belongs to neither, so only a hint of it is left.
export const STACKED_TINT = 0.94;
