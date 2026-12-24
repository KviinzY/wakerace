import { StyleSheet } from 'react-native';

/**
 * WakeRace "Fresh Morning Light" palette:
 * Warm sunlit linen canvas paired with crisp pure-white elevated cards,
 * Signature Sunrise Coral primary actions, Botanical Sage success states,
 * Honey Gold streaks, and Editorial Ink typography — zero neon, zero dark gloom.
 */
export const COLORS = {
  bg: '#F7F4EE',
  surface: '#EFEAE0',
  surfaceElevated: '#FFFFFF',
  glass: '#FFFFFF',
  glassElevated: '#FFFFFF',
  border: '#E6DFD3',
  borderElevated: '#DFD7C8',
  borderStrong: 'rgba(240, 90, 55, 0.36)',
  text: '#17191E',
  textMuted: '#636A78',
  textDim: '#9197A3',
  // Signature Sunrise Coral
  primary: '#F05A37',
  primarySoft: '#FFF0EB',
  // Botanical Sage Green (kept alias `volt`/`emerald` for compatibility)
  mint: '#169C6B',
  mintSoft: '#E8F7F1',
  volt: '#169C6B',
  voltSoft: '#E8F7F1',
  emerald: '#169C6B',
  emeraldSoft: '#E8F7F1',
  // Clear Morning Sky Blue
  cyan: '#2574D9',
  cyanSoft: '#EAF3FE',
  // Warm Terracotta Apricot
  violet: '#D96B27',
  violetSoft: '#FEF2E8',
  // Warm Honey Gold
  amber: '#D98218',
  amberSoft: '#FEF5E6',
  // Editorial Berry Red (penalties / danger)
  crimson: '#D92D4B',
  crimsonSoft: '#FDECEF',
};

const cardShadow = {
  shadowColor: '#2B2116',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.055,
  shadowRadius: 12,
  elevation: 2,
};

const elevatedShadow = {
  shadowColor: '#2B2116',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.08,
  shadowRadius: 18,
  elevation: 4,
};

export const UI = StyleSheet.create({
  card: {
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    ...cardShadow,
  },
  cardElevated: {
    backgroundColor: COLORS.glassElevated,
    borderColor: COLORS.borderElevated,
    borderWidth: 1,
    borderRadius: 22,
    padding: 18,
    ...elevatedShadow,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.borderElevated,
    backgroundColor: '#FFFFFF',
  },
  input: {
    minWidth: 0,
    backgroundColor: COLORS.surface,
    borderColor: COLORS.borderElevated,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: COLORS.text,
    fontSize: 15,
  },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    shadowColor: '#F05A37',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 4,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
  },
  mintBtn: {
    backgroundColor: COLORS.mint,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    shadowColor: '#169C6B',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 3,
  },
  mintBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
  },
  secondaryBtn: {
    backgroundColor: '#FFFFFF',
    borderColor: COLORS.borderElevated,
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  secondaryBtnText: {
    color: COLORS.text,
    fontWeight: '700',
    fontSize: 13,
  },
  dangerBtn: {
    backgroundColor: COLORS.crimsonSoft,
    borderColor: 'rgba(217, 45, 75, 0.30)',
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
});
