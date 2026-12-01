import React, { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";
import { BlurView } from "expo-blur";
import { PALETTES, PaperTextureId, ThemeTokens } from "../theme";

export { PALETTES };
export type GlassThemeTokens = ThemeTokens;

function seededRand(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GRAIN_SPECKS = (() => {
  const rand = seededRand(20261126);
  return Array.from({ length: 180 }).map((_, i) => ({
    key: `g-${i}`,
    leftPct: `${(rand() * 99).toFixed(2)}%` as const,
    topPct: `${(rand() * 99).toFixed(2)}%` as const,
    size: rand() > 0.72 ? 2 : 1.25,
    alpha: 0.25 + rand() * 0.75,
    light: rand() > 0.5,
  }));
})();

const ROUGH_PAPER_FIBERS = (() => {
  const rand = seededRand(98765431);
  return Array.from({ length: 120 }).map((_, i) => ({
    key: `f-${i}`,
    leftPct: `${(rand() * 98).toFixed(2)}%` as const,
    topPct: `${(rand() * 98).toFixed(2)}%` as const,
    w: 2 + rand() * 5.5,
    h: 0.9 + rand() * 1.1,
    rot: `${Math.round(rand() * 180)}deg`,
    alpha: 0.18 + rand() * 0.55,
    light: rand() > 0.55,
  }));
})();

const ROUGH_PAPER_PITS = (() => {
  const rand = seededRand(44112233);
  return Array.from({ length: 42 }).map((_, i) => ({
    key: `p-${i}`,
    leftPct: `${(rand() * 96).toFixed(2)}%` as const,
    topPct: `${(rand() * 96).toFixed(2)}%` as const,
    size: 10 + rand() * 26,
    alpha: 0.08 + rand() * 0.16,
    light: rand() > 0.5,
  }));
})();

/**
 * Tactile Surface Texture Overlay for Note Sheets:
 * - "paper": rough organic cotton paper with subtle multi-scale pits and micro-fibers (no straight lines)
 * - "grain": real irregular photographic/paper grain distribution
 * - "dots" / "grid": structured notebook guides
 */
export function PaperSurfaceTexture({
  texture = "none",
  dark = false,
}: {
  texture?: PaperTextureId;
  dark?: boolean;
}) {
  if (!texture || texture === "none") return null;

  if (texture === "grain") {
    const baseDark = dark ? 0.14 : 0.12;
    const baseLight = dark ? 0.09 : 0.24;
    return (
      <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} pointerEvents="none">
        {GRAIN_SPECKS.map((s) => (
          <View
            key={s.key}
            style={{
              position: "absolute",
              left: s.leftPct,
              top: s.topPct,
              width: s.size,
              height: s.size,
              borderRadius: s.size * 0.5,
              backgroundColor: s.light
                ? `rgba(255,255,255,${(baseLight * s.alpha).toFixed(3)})`
                : `rgba(18,18,22,${(baseDark * s.alpha).toFixed(3)})`,
            }}
          />
        ))}
      </View>
    );
  }

  if (texture === "paper") {
    const pitDark = dark ? 0.07 : 0.045;
    const pitLight = dark ? 0.05 : 0.14;
    const fibDark = dark ? 0.11 : 0.085;
    const fibLight = dark ? 0.07 : 0.18;
    return (
      <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} pointerEvents="none">
        {ROUGH_PAPER_PITS.map((p) => (
          <View
            key={p.key}
            style={{
              position: "absolute",
              left: p.leftPct,
              top: p.topPct,
              width: p.size,
              height: p.size * 0.85,
              borderRadius: p.size * 0.5,
              backgroundColor: p.light
                ? `rgba(255,255,255,${(pitLight * p.alpha).toFixed(3)})`
                : `rgba(38,32,24,${(pitDark * p.alpha).toFixed(3)})`,
            }}
          />
        ))}
        {ROUGH_PAPER_FIBERS.map((f) => (
          <View
            key={f.key}
            style={{
              position: "absolute",
              left: f.leftPct,
              top: f.topPct,
              width: f.w,
              height: f.h,
              borderRadius: 1,
              transform: [{ rotate: f.rot }],
              backgroundColor: f.light
                ? `rgba(255,255,255,${(fibLight * f.alpha).toFixed(3)})`
                : `rgba(45,38,28,${(fibDark * f.alpha).toFixed(3)})`,
            }}
          />
        ))}
      </View>
    );
  }

  const guideColor = dark ? "rgba(255,255,255,0.06)" : "rgba(20,20,24,0.06)";
  if (texture === "grid") {
    return (
      <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} pointerEvents="none">
        {Array.from({ length: 34 }).map((_, i) => (
          <View
            key={`gh-${i}`}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 28 + i * 26,
              height: StyleSheet.hairlineWidth,
              backgroundColor: guideColor,
            }}
          />
        ))}
        {Array.from({ length: 15 }).map((_, i) => (
          <View
            key={`gv-${i}`}
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: i * 26,
              width: StyleSheet.hairlineWidth,
              backgroundColor: guideColor,
            }}
          />
        ))}
      </View>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} pointerEvents="none">
      {Array.from({ length: 24 }).map((_, r) => (
        <View
          key={`dr-${r}`}
          style={{ flexDirection: "row", justifyContent: "space-around", marginTop: 24 }}
        >
          {Array.from({ length: 12 }).map((__, c) => (
            <View
              key={`dc-${r}-${c}`}
              style={{ width: 2, height: 2, borderRadius: 1, backgroundColor: guideColor }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

/**
 * iOS 26 Native Liquid Glass Floating Capsule (Tab Bar / Action Pill):
 * Uses native BlurView + specular hairline border + subtle depth shadow.
 */
export function LiquidGlassCapsule({
  tokens,
  reduceTransparency = false,
  children,
  style,
  contentStyle,
  radius = 30,
}: {
  tokens: ThemeTokens;
  reduceTransparency?: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  radius?: number;
}) {
  const useBlur = Platform.OS === "ios" && !reduceTransparency;
  return (
    <View
      style={[
        {
          borderRadius: radius,
          borderCurve: "continuous",
          overflow: "hidden",
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: tokens.dark
            ? "rgba(255, 255, 255, 0.16)"
            : "rgba(255, 255, 255, 0.78)",
          backgroundColor: useBlur
            ? tokens.dark
              ? "rgba(26, 26, 32, 0.62)"
              : "rgba(252, 252, 255, 0.72)"
            : tokens.barFillOpaque,
          shadowColor: "#000000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: tokens.dark ? 0.36 : 0.12,
          shadowRadius: 20,
          elevation: 8,
        },
        style,
      ]}
    >
      {useBlur && (
        <BlurView
          intensity={56}
          tint={tokens.blurTint as any}
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
        />
      )}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          left: 12,
          right: 12,
          height: StyleSheet.hairlineWidth,
          backgroundColor: tokens.dark
            ? "rgba(255, 255, 255, 0.22)"
            : "rgba(255, 255, 255, 0.92)",
        }}
      />
      <View style={contentStyle}>{children}</View>
    </View>
  );
}

/**
 * Accessibility hook honoring Apple HIG `liquid-glass.md` & `accessibility.md`:
 * - Reduce Transparency -> switch floating bars to opaque fills
 * - Reduce Motion -> replace springs/slides with gentle fades
 */
export function useSystemAccessibility() {
  const [reduceTransparency, setReduceTransparency] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceTransparencyEnabled?.()
      .then((val) => {
        if (mounted) setReduceTransparency(Boolean(val));
      })
      .catch(() => {});
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((val) => {
        if (mounted) setReduceMotion(Boolean(val));
      })
      .catch(() => {});

    const subTrans = AccessibilityInfo.addEventListener?.(
      "reduceTransparencyChanged",
      (val) => setReduceTransparency(Boolean(val))
    );
    const subMotion = AccessibilityInfo.addEventListener?.(
      "reduceMotionChanged",
      (val) => setReduceMotion(Boolean(val))
    );

    return () => {
      mounted = false;
      subTrans?.remove?.();
      subMotion?.remove?.();
    };
  }, []);

  return { reduceTransparency, reduceMotion };
}

/**
 * Calm solid stage background (replaces AI purple/blue orbs per Unslop & HIG).
 */
export function LiquidAmbientBackdrop({ tokens }: { tokens: ThemeTokens }) {
  return (
    <View
      style={[StyleSheet.absoluteFill, { backgroundColor: tokens.stageBg }]}
      pointerEvents="none"
    />
  );
}

interface TranslucentBarProps {
  tokens: ThemeTokens;
  reduceTransparency?: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  radius?: number;
  borderTopOnly?: boolean;
  borderBottomOnly?: boolean;
}

/**
 * Apple HIG Functional Layer Translucent Bar (`liquid-glass.md`):
 * Reserved strictly for floating navigation bars, tab bars, and keyboard toolbars.
 * Never used on content cards or list rows.
 */
export function TranslucentBar({
  tokens,
  reduceTransparency = false,
  children,
  style,
  contentStyle,
  radius = 0,
  borderTopOnly = false,
  borderBottomOnly = false,
}: TranslucentBarProps) {
  const useBlur = Platform.OS === "ios" && !reduceTransparency;

  return (
    <View
      style={[
        styles.barOuter,
        radius > 0 && { borderRadius: radius, borderWidth: StyleSheet.hairlineWidth },
        borderTopOnly && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderBottomWidth: 0,
          borderLeftWidth: 0,
          borderRightWidth: 0,
        },
        borderBottomOnly && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderTopWidth: 0,
          borderLeftWidth: 0,
          borderRightWidth: 0,
        },
        {
          borderColor: tokens.barBorder,
          backgroundColor: useBlur ? tokens.barFill : tokens.barFillOpaque,
        },
        style,
      ]}
    >
      {useBlur && (
        <BlurView
          intensity={36}
          tint={tokens.blurTint as any}
          style={[StyleSheet.absoluteFill, radius > 0 ? { borderRadius: radius } : null]}
        />
      )}
      <View style={contentStyle}>{children}</View>
    </View>
  );
}

interface BottomSheetModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  doneLabel?: string;
  onDone?: () => void;
  cancelLabel?: string;
  tokens: ThemeTokens;
  reduceMotion?: boolean;
  children: React.ReactNode;
  bottomInset?: number;
}

/**
 * Apple HIG Sheet (`sheets.md`):
 * - Visible top grabber (`36x5pt`)
 * - Swipe down to dismiss with direct 1:1 tracking and spring snap
 * - Leading Cancel / Center Title / Optional Trailing Done (never trapping user)
 * - Only one sheet presented at a time
 */
export function BottomSheetModal({
  visible,
  onClose,
  title,
  doneLabel,
  onDone,
  cancelLabel = "Fechar",
  tokens,
  reduceMotion = false,
  children,
  bottomInset = 16,
}: BottomSheetModalProps) {
  const translateY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      translateY.setValue(0);
    }
  }, [visible, translateY]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) {
          translateY.setValue(g.dy);
        } else {
          // Subtle rubber-banding upward (`emilkowalski/apple-design`)
          translateY.setValue(g.dy * 0.18);
        }
      },
      onPanResponderRelease: (_, g) => {
        const projected = g.dy + (g.vy * 120);
        if (projected > 140 || g.vy > 0.85) {
          Animated.timing(translateY, {
            toValue: 520,
            duration: reduceMotion ? 80 : 180,
            useNativeDriver: true,
          }).start(() => {
            translateY.setValue(0);
            onClose();
          });
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            damping: 26,
            stiffness: 280,
            mass: 0.9,
            useNativeDriver: true,
          }).start();
        }
      },
    })
  ).current;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.sheetBackdrop}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fechar painel" />
        <Animated.View
          style={[
            styles.sheetContainer,
            {
              backgroundColor: tokens.stageBg,
              borderColor: tokens.border,
              paddingBottom: Math.max(24, bottomInset + 8),
              transform: [{ translateY }],
            },
          ]}
        >
          {/* Grabber & Header Drag Region */}
          <View {...panResponder.panHandlers} style={styles.sheetDragArea}>
            <View
              style={[
                styles.grabber,
                {
                  backgroundColor: tokens.dark
                    ? "rgba(255,255,255,0.24)"
                    : "rgba(0,0,0,0.18)",
                },
              ]}
            />
            <View style={styles.sheetHeaderRow}>
              <Pressable
                onPress={onClose}
                hitSlop={12}
                style={({ pressed }) => [
                  styles.sheetHeaderBtn,
                  { opacity: pressed ? 0.55 : 1 },
                ]}
              >
                <Text style={[styles.sheetCancelText, { color: tokens.accent }]}>
                  {cancelLabel}
                </Text>
              </Pressable>

              <Text
                style={[styles.sheetTitle, { color: tokens.textPrimary }]}
                numberOfLines={1}
              >
                {title}
              </Text>

              {onDone && doneLabel ? (
                <Pressable
                  onPress={onDone}
                  hitSlop={12}
                  style={({ pressed }) => [
                    styles.sheetHeaderBtn,
                    styles.sheetHeaderBtnRight,
                    { opacity: pressed ? 0.55 : 1 },
                  ]}
                >
                  <Text style={[styles.sheetDoneText, { color: tokens.accent }]}>
                    {doneLabel}
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.sheetHeaderBtn} />
              )}
            </View>
          </View>

          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

interface SegmentedControlProps<T extends string> {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  tokens: ThemeTokens;
}

/**
 * iOS Liquid Glass Segmented Control:
 * Translucent frosted capsule track with specular hairline highlight and glass active pill.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  tokens,
  reduceTransparency = false,
}: SegmentedControlProps<T> & { reduceTransparency?: boolean }) {
  const useBlur = Platform.OS === "ios" && !reduceTransparency;
  return (
    <View
      style={[
        styles.segmentTrack,
        {
          backgroundColor: useBlur
            ? tokens.dark
              ? "rgba(255, 255, 255, 0.08)"
              : "rgba(120, 120, 128, 0.14)"
            : tokens.elevated,
          borderColor: tokens.dark
            ? "rgba(255, 255, 255, 0.12)"
            : "rgba(255, 255, 255, 0.65)",
        },
      ]}
    >
      {useBlur && (
        <BlurView
          intensity={32}
          tint={tokens.blurTint as any}
          style={[StyleSheet.absoluteFill, { borderRadius: 12 }]}
        />
      )}
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <Pressable
            key={opt.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.id)}
            style={({ pressed }) => [
              styles.segmentItem,
              active && [
                styles.segmentItemActive,
                {
                  backgroundColor: tokens.dark
                    ? "rgba(255, 255, 255, 0.18)"
                    : "rgba(255, 255, 255, 0.90)",
                  borderColor: tokens.dark
                    ? "rgba(255, 255, 255, 0.22)"
                    : "rgba(255, 255, 255, 0.95)",
                  shadowOpacity: tokens.dark ? 0.30 : 0.10,
                },
              ],
              pressed && !active && { opacity: 0.68 },
            ]}
          >
            <Text
              style={[
                styles.segmentLabel,
                {
                  color: active ? tokens.textPrimary : tokens.textSecondary,
                  fontWeight: active ? "600" : "500",
                },
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * iOS Liquid Glass Toggle Switch:
 * Frosted translucent pill track with animated glossy glass thumb.
 */
export function LiquidGlassSwitch({
  value,
  onValueChange,
  tokens,
  reduceTransparency = false,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  tokens: ThemeTokens;
  reduceTransparency?: boolean;
}) {
  const anim = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(anim, {
      toValue: value ? 1 : 0,
      damping: 22,
      stiffness: 280,
      mass: 0.7,
      useNativeDriver: true,
    }).start();
  }, [value, anim]);

  const thumbX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [2, 22],
  });
  const useBlur = Platform.OS === "ios" && !reduceTransparency;

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      onPress={() => onValueChange(!value)}
      style={[
        styles.glassSwitchTrack,
        {
          backgroundColor: value
            ? tokens.accent
            : useBlur
              ? tokens.dark
                ? "rgba(255,255,255,0.14)"
                : "rgba(120,120,128,0.22)"
              : tokens.elevated,
          borderColor: value
            ? "rgba(255,255,255,0.25)"
            : tokens.dark
              ? "rgba(255,255,255,0.16)"
              : "rgba(255,255,255,0.7)",
        },
      ]}
    >
      {useBlur && !value && (
        <BlurView
          intensity={28}
          tint={tokens.blurTint as any}
          style={[StyleSheet.absoluteFill, { borderRadius: 16 }]}
        />
      )}
      <Animated.View
        style={[
          styles.glassSwitchThumb,
          {
            transform: [{ translateX: thumbX }],
          },
        ]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  barOuter: {
    overflow: "hidden",
    borderCurve: "continuous",
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.40)",
    justifyContent: "flex-end",
  },
  sheetContainer: {
    maxHeight: "90%",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderCurve: "continuous",
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sheetDragArea: {
    paddingTop: 8,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  grabber: {
    width: 36,
    height: 5,
    borderRadius: 3,
    alignSelf: "center",
    marginBottom: 8,
  },
  sheetHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 36,
  },
  sheetHeaderBtn: {
    minWidth: 72,
    minHeight: 44,
    justifyContent: "center",
  },
  sheetHeaderBtnRight: {
    alignItems: "flex-end",
  },
  sheetCancelText: {
    fontSize: 16,
    fontWeight: "400",
  },
  sheetDoneText: {
    fontSize: 16,
    fontWeight: "600",
  },
  sheetTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 16,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  segmentTrack: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 12,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  segmentItem: {
    flex: 1,
    minHeight: 34,
    paddingHorizontal: 8,
    borderRadius: 9.5,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  segmentItemActive: {
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 2,
  },
  segmentLabel: {
    fontSize: 13,
  },
  glassSwitchTrack: {
    width: 50,
    height: 30,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: "center",
    overflow: "hidden",
  },
  glassSwitchThumb: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.96)",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 3,
    elevation: 2,
  },
});
