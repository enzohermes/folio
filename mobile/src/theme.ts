import { Platform } from "react-native";

export type PaletteId = "neutral" | "stone" | "slate" | "sage";
export type EditorFontId = "sans" | "serif" | "mono";
export type LineSpacingId = "compact" | "comfortable";
export type NoteCardAccent = "" | "blue" | "sage" | "amber" | "rose";
export type SystemTextureId = "none" | "grain" | "paper" | "dots" | "grid";
export type PaperColorId = "" | "cream" | "sand" | "mist" | "sage" | "rose" | "graphite";
export type PaperTextureId = "none" | "paper" | "grain" | "dots" | "grid";
export type PaperWidthId = "compact" | "standard" | "wide" | "full";
export type BackdropColorId = "" | "stone" | "slate" | "sage" | "sand" | "graphite";
export type BackdropTextureId = "none" | "grain" | "dots" | "grid" | "linen";

export const PAPER_COLORS: readonly {
  id: PaperColorId;
  label: string;
  light: string;
  dark: string;
  swatch: string;
}[] = [
  { id: "", label: "Padrão", light: "", dark: "", swatch: "#FFFFFF" },
  { id: "cream", label: "Creme", light: "#FAF6EE", dark: "#1C1915", swatch: "#F5ECD9" },
  { id: "sand", label: "Areia", light: "#F5EFE4", dark: "#1E1B16", swatch: "#E8DDC8" },
  { id: "mist", label: "Névoa", light: "#F1F5FB", dark: "#131922", swatch: "#DAE6F6" },
  { id: "sage", label: "Sálvia", light: "#F0F6F2", dark: "#121C16", swatch: "#D6E8DC" },
  { id: "rose", label: "Rosé", light: "#FBF2F4", dark: "#211519", swatch: "#F5DCE2" },
  { id: "graphite", label: "Grafite", light: "#F2F2F4", dark: "#141417", swatch: "#3F3F46" },
];

export const BACKDROP_COLORS: readonly {
  id: BackdropColorId;
  label: string;
  light: string;
  dark: string;
  swatch: string;
}[] = [
  { id: "", label: "Nenhum", light: "", dark: "", swatch: "transparent" },
  { id: "stone", label: "Pedra", light: "#E7E2D8", dark: "#171512", swatch: "#DFD8CA" },
  { id: "slate", label: "Ardósia", light: "#DCE4EE", dark: "#121722", swatch: "#CFDCEB" },
  { id: "sage", label: "Sálvia", light: "#DCE7DF", dark: "#101914", swatch: "#CFE0D4" },
  { id: "sand", label: "Areia", light: "#EFE3CF", dark: "#1C1711", swatch: "#E6D5B8" },
  { id: "graphite", label: "Grafite", light: "#27272A", dark: "#09090B", swatch: "#27272A" },
];

export const LETTER_COLORS: readonly { id: string; label: string; hex: string }[] = [
  { id: "", label: "Padrão", hex: "" },
  { id: "#18181B", label: "Preto", hex: "#18181B" },
  { id: "#52525B", label: "Grafite", hex: "#52525B" },
  { id: "#A1A1AA", label: "Cinza", hex: "#A1A1AA" },
  { id: "#F4F4F5", label: "Branco", hex: "#F4F4F5" },
  { id: "#DC2626", label: "Vermelho", hex: "#DC2626" },
  { id: "#E11D48", label: "Rosa", hex: "#E11D48" },
  { id: "#EA580C", label: "Laranja", hex: "#EA580C" },
  { id: "#D97706", label: "Âmbar", hex: "#D97706" },
  { id: "#CA8A04", label: "Amarelo", hex: "#CA8A04" },
  { id: "#65A30D", label: "Lima", hex: "#65A30D" },
  { id: "#059669", label: "Verde", hex: "#059669" },
  { id: "#0D9488", label: "Turquesa", hex: "#0D9488" },
  { id: "#0891B2", label: "Ciano", hex: "#0891B2" },
  { id: "#2563EB", label: "Azul", hex: "#2563EB" },
  { id: "#7C3AED", label: "Roxo", hex: "#7C3AED" },
];

export function resolvePaperColor(id: PaperColorId | undefined, dark: boolean): string | null {
  if (!id) return null;
  const found = PAPER_COLORS.find((p) => p.id === id);
  if (!found) return null;
  return (dark ? found.dark : found.light) || null;
}

export function resolveBackdropColor(id: BackdropColorId | undefined, dark: boolean): string | null {
  if (!id) return null;
  const found = BACKDROP_COLORS.find((b) => b.id === id);
  if (!found) return null;
  return (dark ? found.dark : found.light) || null;
}

export interface ThemeTokens {
  dark: boolean;
  // Content Layer (Opaque standard surfaces — never Liquid Glass per Apple HIG)
  stageBg: string;        // System grouped background
  surface: string;        // Inset grouped row / Craft document card
  surfacePressed: string; // Instant touch-down feedback surface
  elevated: string;       // Modal sheet / input field / segmented track
  editorBg: string;       // Distraction-free note page
  codeBg: string;         // Inline / fenced code block surface
  separator: string;      // 1px / hairline row divider (6–10% contrast)
  border: string;         // Crisp card border

  // Typography Hierarchy (3 roles, all >= 4.5:1 WCAG AA)
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;

  // Single Chrome Accent + Primary Solid Action
  accent: string;
  accentSoft: string;
  primaryBtnBg: string;
  primaryBtnText: string;

  // Toned Semantic Signals (Unslop ramp)
  ok: string;
  okSoft: string;
  danger: string;
  dangerSoft: string;
  warning: string;

  // Functional Layer Only (Tab bar, Toolbar scroll edge, Sheets)
  barFill: string;
  barFillOpaque: string;
  barBorder: string;
  blurTint: "light" | "dark" | "systemChromeMaterialLight" | "systemChromeMaterialDark";

  // Legacy compatibility fields
  glassFill: string;
  glassFillElevated: string;
  glassBorder: string;
  specularTop: string;
  accentText: string;
}

export const PALETTES: Record<
  PaletteId,
  { name: string; subtitle: string; swatch: string; dark: ThemeTokens; light: ThemeTokens }
> = {
  neutral: {
    name: "Grafite",
    subtitle: "Neutro de estúdio",
    swatch: "#2563EB",
    light: {
      dark: false,
      stageBg: "#F2F2F7",
      surface: "#FFFFFF",
      surfacePressed: "#ECECF1",
      elevated: "#E6E6EC",
      editorBg: "#FFFFFF",
      codeBg: "#F4F4F6",
      separator: "rgba(23, 23, 28, 0.08)",
      border: "rgba(23, 23, 28, 0.09)",
      textPrimary: "#171717",
      textSecondary: "#52525B",
      textTertiary: "#6E6E77",
      accent: "#1D4ED8",
      accentSoft: "rgba(29, 78, 216, 0.10)",
      primaryBtnBg: "#171717",
      primaryBtnText: "#FFFFFF",
      ok: "#15803D",
      okSoft: "rgba(21, 128, 61, 0.10)",
      danger: "#DC2626",
      dangerSoft: "rgba(220, 38, 38, 0.10)",
      warning: "#B45309",
      barFill: "rgba(248, 248, 251, 0.78)",
      barFillOpaque: "#F8F8FB",
      barBorder: "rgba(23, 23, 28, 0.09)",
      blurTint: Platform.OS === "ios" ? "systemChromeMaterialLight" : "light",
      glassFill: "#FFFFFF",
      glassFillElevated: "#F4F4F6",
      glassBorder: "rgba(23, 23, 28, 0.09)",
      specularTop: "transparent",
      accentText: "#FFFFFF",
    },
    dark: {
      dark: true,
      stageBg: "#0C0C0E",
      surface: "#161619",
      surfacePressed: "#222227",
      elevated: "#232329",
      editorBg: "#111114",
      codeBg: "#1B1B20",
      separator: "rgba(237, 237, 242, 0.08)",
      border: "rgba(237, 237, 242, 0.10)",
      textPrimary: "#EDEDEF",
      textSecondary: "#A1A1AA",
      textTertiary: "#8A8A93",
      accent: "#60A5FA",
      accentSoft: "rgba(96, 165, 250, 0.14)",
      primaryBtnBg: "#EDEDEF",
      primaryBtnText: "#121215",
      ok: "#4CC38A",
      okSoft: "rgba(76, 195, 138, 0.14)",
      danger: "#E5484D",
      dangerSoft: "rgba(229, 72, 77, 0.14)",
      warning: "#E5B84B",
      barFill: "rgba(20, 20, 24, 0.76)",
      barFillOpaque: "#16161A",
      barBorder: "rgba(255, 255, 255, 0.10)",
      blurTint: Platform.OS === "ios" ? "systemChromeMaterialDark" : "dark",
      glassFill: "#161619",
      glassFillElevated: "#232329",
      glassBorder: "rgba(255, 255, 255, 0.10)",
      specularTop: "transparent",
      accentText: "#121215",
    },
  },
  stone: {
    name: "Caderno",
    subtitle: "Papel e tinta quente",
    swatch: "#B45309",
    light: {
      dark: false,
      stageBg: "#F4F1EA",
      surface: "#FCFBF8",
      surfacePressed: "#ECE7DD",
      elevated: "#E8E2D7",
      editorBg: "#FCFBF8",
      codeBg: "#F2EFE8",
      separator: "rgba(31, 27, 22, 0.08)",
      border: "rgba(31, 27, 22, 0.09)",
      textPrimary: "#1F1B16",
      textSecondary: "#5C544B",
      textTertiary: "#766D62",
      accent: "#9A5208",
      accentSoft: "rgba(154, 82, 8, 0.11)",
      primaryBtnBg: "#1F1B16",
      primaryBtnText: "#FCFBF8",
      ok: "#15803D",
      okSoft: "rgba(21, 128, 61, 0.10)",
      danger: "#C92A2A",
      dangerSoft: "rgba(201, 42, 42, 0.10)",
      warning: "#9A5208",
      barFill: "rgba(250, 247, 241, 0.80)",
      barFillOpaque: "#FAF7F1",
      barBorder: "rgba(31, 27, 22, 0.09)",
      blurTint: Platform.OS === "ios" ? "systemChromeMaterialLight" : "light",
      glassFill: "#FCFBF8",
      glassFillElevated: "#F2EFE8",
      glassBorder: "rgba(31, 27, 22, 0.09)",
      specularTop: "transparent",
      accentText: "#FCFBF8",
    },
    dark: {
      dark: true,
      stageBg: "#11100E",
      surface: "#1A1815",
      surfacePressed: "#26231E",
      elevated: "#27241F",
      editorBg: "#151311",
      codeBg: "#201E1A",
      separator: "rgba(239, 233, 222, 0.08)",
      border: "rgba(239, 233, 222, 0.10)",
      textPrimary: "#EFE9DE",
      textSecondary: "#AAA398",
      textTertiary: "#8E877C",
      accent: "#F0B45A",
      accentSoft: "rgba(240, 180, 90, 0.14)",
      primaryBtnBg: "#EFE9DE",
      primaryBtnText: "#161411",
      ok: "#4CC38A",
      okSoft: "rgba(76, 195, 138, 0.14)",
      danger: "#E5484D",
      dangerSoft: "rgba(229, 72, 77, 0.14)",
      warning: "#F0B45A",
      barFill: "rgba(24, 22, 19, 0.78)",
      barFillOpaque: "#1A1815",
      barBorder: "rgba(239, 233, 222, 0.10)",
      blurTint: Platform.OS === "ios" ? "systemChromeMaterialDark" : "dark",
      glassFill: "#1A1815",
      glassFillElevated: "#27241F",
      glassBorder: "rgba(239, 233, 222, 0.10)",
      specularTop: "transparent",
      accentText: "#161411",
    },
  },
  slate: {
    name: "Tinta",
    subtitle: "Azul técnico",
    swatch: "#0284C7",
    light: {
      dark: false,
      stageBg: "#EEF2F6",
      surface: "#FFFFFF",
      surfacePressed: "#E4EAF1",
      elevated: "#E1E7EF",
      editorBg: "#FFFFFF",
      codeBg: "#F1F5F9",
      separator: "rgba(15, 23, 42, 0.08)",
      border: "rgba(15, 23, 42, 0.09)",
      textPrimary: "#0F172A",
      textSecondary: "#475569",
      textTertiary: "#64748B",
      accent: "#0369A1",
      accentSoft: "rgba(3, 105, 161, 0.10)",
      primaryBtnBg: "#0F172A",
      primaryBtnText: "#FFFFFF",
      ok: "#15803D",
      okSoft: "rgba(21, 128, 61, 0.10)",
      danger: "#DC2626",
      dangerSoft: "rgba(220, 38, 38, 0.10)",
      warning: "#B45309",
      barFill: "rgba(245, 248, 252, 0.80)",
      barFillOpaque: "#F5F8FC",
      barBorder: "rgba(15, 23, 42, 0.09)",
      blurTint: Platform.OS === "ios" ? "systemChromeMaterialLight" : "light",
      glassFill: "#FFFFFF",
      glassFillElevated: "#F1F5F9",
      glassBorder: "rgba(15, 23, 42, 0.09)",
      specularTop: "transparent",
      accentText: "#FFFFFF",
    },
    dark: {
      dark: true,
      stageBg: "#0A0D14",
      surface: "#121722",
      surfacePressed: "#1B2232",
      elevated: "#1D2434",
      editorBg: "#0E121B",
      codeBg: "#171D2B",
      separator: "rgba(238, 240, 245, 0.08)",
      border: "rgba(238, 240, 245, 0.10)",
      textPrimary: "#EEF0F5",
      textSecondary: "#A3A9B8",
      textTertiary: "#848C9E",
      accent: "#38BDF8",
      accentSoft: "rgba(56, 189, 248, 0.14)",
      primaryBtnBg: "#EEF0F5",
      primaryBtnText: "#0B0E16",
      ok: "#4CC38A",
      okSoft: "rgba(76, 195, 138, 0.14)",
      danger: "#E5484D",
      dangerSoft: "rgba(229, 72, 77, 0.14)",
      warning: "#E5B84B",
      barFill: "rgba(16, 20, 30, 0.78)",
      barFillOpaque: "#121722",
      barBorder: "rgba(238, 240, 245, 0.10)",
      blurTint: Platform.OS === "ios" ? "systemChromeMaterialDark" : "dark",
      glassFill: "#121722",
      glassFillElevated: "#1D2434",
      glassBorder: "rgba(238, 240, 245, 0.10)",
      specularTop: "transparent",
      accentText: "#0B0E16",
    },
  },
  sage: {
    name: "Sálvia",
    subtitle: "Verde botânico calmo",
    swatch: "#2F6F4E",
    light: {
      dark: false,
      stageBg: "#EFF2EF",
      surface: "#FFFFFF",
      surfacePressed: "#E4EAE5",
      elevated: "#E1E7E2",
      editorBg: "#FFFFFF",
      codeBg: "#F2F5F2",
      separator: "rgba(20, 29, 23, 0.08)",
      border: "rgba(20, 29, 23, 0.09)",
      textPrimary: "#141D17",
      textSecondary: "#4B5950",
      textTertiary: "#66756B",
      accent: "#236343",
      accentSoft: "rgba(35, 99, 67, 0.10)",
      primaryBtnBg: "#141D17",
      primaryBtnText: "#FFFFFF",
      ok: "#15803D",
      okSoft: "rgba(21, 128, 61, 0.10)",
      danger: "#DC2626",
      dangerSoft: "rgba(220, 38, 38, 0.10)",
      warning: "#B45309",
      barFill: "rgba(246, 248, 246, 0.80)",
      barFillOpaque: "#F6F8F6",
      barBorder: "rgba(20, 29, 23, 0.09)",
      blurTint: Platform.OS === "ios" ? "systemChromeMaterialLight" : "light",
      glassFill: "#FFFFFF",
      glassFillElevated: "#F2F5F2",
      glassBorder: "rgba(20, 29, 23, 0.09)",
      specularTop: "transparent",
      accentText: "#FFFFFF",
    },
    dark: {
      dark: true,
      stageBg: "#0B0E0C",
      surface: "#141916",
      surfacePressed: "#1E2621",
      elevated: "#202823",
      editorBg: "#0F1411",
      codeBg: "#19201C",
      separator: "rgba(236, 243, 238, 0.08)",
      border: "rgba(236, 243, 238, 0.10)",
      textPrimary: "#ECF3EE",
      textSecondary: "#A2B0A6",
      textTertiary: "#859489",
      accent: "#5EEAD4",
      accentSoft: "rgba(94, 234, 212, 0.14)",
      primaryBtnBg: "#ECF3EE",
      primaryBtnText: "#0C120E",
      ok: "#4CC38A",
      okSoft: "rgba(76, 195, 138, 0.14)",
      danger: "#E5484D",
      dangerSoft: "rgba(229, 72, 77, 0.14)",
      warning: "#E5B84B",
      barFill: "rgba(18, 23, 20, 0.78)",
      barFillOpaque: "#141916",
      barBorder: "rgba(236, 243, 238, 0.10)",
      blurTint: Platform.OS === "ios" ? "systemChromeMaterialDark" : "dark",
      glassFill: "#141916",
      glassFillElevated: "#202823",
      glassBorder: "rgba(236, 243, 238, 0.10)",
      specularTop: "transparent",
      accentText: "#0C120E",
    },
  },
};

/**
 * Craft-inspired muted spot pastel accents for document cards & page headers.
 * Derived from `minimalist-ui` spot pastels with dark-mode equivalents.
 */
export function getCardAccentColors(
  colorKey: string | undefined,
  dark: boolean,
  fallbackAccent: string
): { stripe: string; tintBg: string | null } {
  switch (colorKey) {
    case "blue":
      return dark
        ? { stripe: "#60A5FA", tintBg: "rgba(96, 165, 250, 0.08)" }
        : { stripe: "#1F6C9F", tintBg: "#F3F9FD" };
    case "sage":
      return dark
        ? { stripe: "#4CC38A", tintBg: "rgba(76, 195, 138, 0.08)" }
        : { stripe: "#346538", tintBg: "#F4F8F3" };
    case "amber":
      return dark
        ? { stripe: "#E5B84B", tintBg: "rgba(229, 184, 75, 0.08)" }
        : { stripe: "#956400", tintBg: "#FCF8EC" };
    case "rose":
      return dark
        ? { stripe: "#F472B6", tintBg: "rgba(244, 114, 182, 0.08)" }
        : { stripe: "#9F2F2D", tintBg: "#FDF5F5" };
    default:
      return { stripe: fallbackAccent, tintBg: null };
  }
}

export function resolveEditorFontFamily(fontId: EditorFontId = "sans"): string | undefined {
  if (fontId === "serif") {
    return Platform.select({ ios: "Georgia", android: "serif", default: "Georgia" });
  }
  if (fontId === "mono") {
    return Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" });
  }
  return undefined; // System SF Pro on iOS / Roboto on Android (HIG recommended default)
}

export const MONO_FONT = Platform.select({
  ios: "Menlo",
  android: "monospace",
  default: "monospace",
});
