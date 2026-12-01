import React, { useRef } from "react";
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  buildExcerpt,
  buildPreviewLines,
  countNoteStats,
  formatCalendarDateParts,
  StoredNoteRecord,
} from "../storageAndSync";
import { MONO_FONT, ThemeTokens } from "../theme";

export interface NoteSection {
  key: string;
  title: string;
  data: StoredNoteRecord[];
}

export function formatShortStamp(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  }
  const diffDays = Math.floor((now.getTime() - d.getTime()) / 86400000);
  if (diffDays === 1) return "Ontem";
  return d
    .toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })
    .replace(/\./g, "");
}

/**
 * Groups notes chronologically like Apple Notes (`Hoje`, `Ontem`, `Últimos 7 dias`, `Anteriores`).
 */
export function groupNotesByDate(notes: StoredNoteRecord[]): NoteSection[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;
  const startOfWeek = startOfToday - 7 * 86400000;
  const startOfMonth = startOfToday - 30 * 86400000;

  const buckets: Record<string, StoredNoteRecord[]> = {
    today: [],
    yesterday: [],
    week: [],
    month: [],
    older: [],
  };

  for (const n of notes) {
    const t = new Date(n.updated_at).getTime();
    if (t >= startOfToday) buckets.today.push(n);
    else if (t >= startOfYesterday) buckets.yesterday.push(n);
    else if (t >= startOfWeek) buckets.week.push(n);
    else if (t >= startOfMonth) buckets.month.push(n);
    else buckets.older.push(n);
  }

  const out: NoteSection[] = [];
  if (buckets.today.length) out.push({ key: "today", title: "Hoje", data: buckets.today });
  if (buckets.yesterday.length)
    out.push({ key: "yesterday", title: "Ontem", data: buckets.yesterday });
  if (buckets.week.length)
    out.push({ key: "week", title: "Últimos 7 dias", data: buckets.week });
  if (buckets.month.length)
    out.push({ key: "month", title: "Últimos 30 dias", data: buckets.month });
  if (buckets.older.length)
    out.push({ key: "older", title: "Anteriores", data: buckets.older });
  return out;
}

interface CraftPinnedCardProps {
  note: StoredNoteRecord;
  tokens: ThemeTokens;
  selected: boolean;
  multiSelectMode: boolean;
  onPress: () => void;
  onLongPress: () => void;
}

/**
 * Craft-inspired tactile document miniature card.
 * Features a signature spine stripe, live miniature block/task preview, and mono timestamp.
 */
export const CraftPinnedCard = React.memo(function CraftPinnedCard({
  note,
  tokens,
  selected,
  multiSelectMode,
  onPress,
  onLongPress,
}: CraftPinnedCardProps) {
  const previewLines = note.locked
    ? ["Nota protegida no cofre"]
    : buildPreviewLines(note.raw_body, note.title, 3);
  const stats = note.locked ? null : countNoteStats(note.raw_body);

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={280}
      accessibilityRole="button"
      accessibilityLabel={`Nota fixada ${note.title || "Sem título"}`}
      style={({ pressed }) => [
        styles.craftCard,
        {
          backgroundColor: tokens.surface,
          borderColor: selected ? tokens.accent : tokens.border,
          borderWidth: selected ? 1.5 : StyleSheet.hairlineWidth,
          transform: [{ scale: pressed ? 0.97 : 1 }],
        },
      ]}
    >
      <View style={styles.craftCardTop}>
        <Text
          style={[styles.craftCardTitle, { color: tokens.textPrimary }]}
          numberOfLines={2}
        >
          {note.title || "Nota sem título"}
        </Text>

        {multiSelectMode ? (
          <Ionicons
            name={selected ? "checkmark-circle" : "ellipse-outline"}
            size={18}
            color={selected ? tokens.accent : tokens.textTertiary}
          />
        ) : note.locked ? (
          <Ionicons name="lock-closed" size={13} color={tokens.textTertiary} />
        ) : note.favorite ? (
          <Ionicons name="star" size={13} color={tokens.warning} />
        ) : null}
      </View>

      <View style={styles.craftPreviewBlock}>
        {previewLines.length === 0 ? (
          <Text style={[styles.craftPreviewLine, { color: tokens.textTertiary }]}>
            Página em branco
          </Text>
        ) : (
          previewLines.map((line, idx) => {
            const taskMatch = line.match(/^[-*]\s+\[([ xX])\]\s+(.*)$/);
            if (taskMatch) {
              const done = taskMatch[1].toLowerCase() === "x";
              return (
                <View key={idx} style={styles.craftMiniTaskRow}>
                  <Ionicons
                    name={done ? "checkbox" : "square-outline"}
                    size={12}
                    color={done ? tokens.ok : tokens.textTertiary}
                  />
                  <Text
                    style={[
                      styles.craftPreviewLine,
                      {
                        color: done ? tokens.textTertiary : tokens.textSecondary,
                        textDecorationLine: done ? "line-through" : "none",
                        flex: 1,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {taskMatch[2]}
                  </Text>
                </View>
              );
            }
            const clean = line
              .replace(/^[#>-]+\s*/, "")
              .replace(/\*\*(.*?)\*\*/g, "$1")
              .replace(/`(.*?)`/g, "$1");
            return (
              <Text
                key={idx}
                style={[
                  styles.craftPreviewLine,
                  {
                    color: note.locked ? tokens.textTertiary : tokens.textSecondary,
                  },
                ]}
                numberOfLines={1}
              >
                {clean}
              </Text>
            );
          })
        )}
      </View>

      <View style={styles.craftCardFooter}>
        <Text
          style={[styles.craftMetaText, { color: tokens.textTertiary }]}
          numberOfLines={1}
        >
          {note.folder ? note.folder.split("/").pop() : formatShortStamp(note.updated_at)}
        </Text>
        {stats && stats.tasksTotal > 0 ? (
          <Text style={[styles.craftMetaMono, { color: tokens.textTertiary }]}>
            {stats.tasksTotal - stats.tasksOpen}/{stats.tasksTotal}
          </Text>
        ) : (
          <Text style={[styles.craftMetaMono, { color: tokens.textTertiary }]}>
            {note.folder ? formatShortStamp(note.updated_at) : ""}
          </Text>
        )}
      </View>
    </Pressable>
  );
});

interface SwipeableNoteRowProps {
  note: StoredNoteRecord;
  tokens: ThemeTokens;
  isFirst: boolean;
  isLast: boolean;
  selected: boolean;
  multiSelectMode: boolean;
  inTrash?: boolean;
  onPress: () => void;
  onLongPress: () => void;
  onTogglePin: () => void;
  onTrashOrRestore: () => void;
}

/**
 * Apple Notes Inset-Grouped Row (`lists-and-tables.md`) with 1:1 swipe actions:
 * - Swipe left reveals Pin + Trash (or Restore in Trash)
 * - Hairline separator aligned with text leading inset (16pt)
 * - Instant touch-down surface state
 */
export const SwipeableNoteRow = React.memo(function SwipeableNoteRow({
  note,
  tokens,
  isFirst,
  isLast,
  selected,
  multiSelectMode,
  inTrash = false,
  onPress,
  onLongPress,
  onTogglePin,
  onTrashOrRestore,
}: SwipeableNoteRowProps) {
  const translateX = useRef(new Animated.Value(0)).current;
  const openOffset = inTrash ? -76 : -144;
  const isOpenRef = useRef(false);

  const closeSwipe = () => {
    isOpenRef.current = false;
    Animated.spring(translateX, {
      toValue: 0,
      damping: 26,
      stiffness: 300,
      mass: 0.8,
      useNativeDriver: true,
    }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        !multiSelectMode && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_, g) => {
        const base = isOpenRef.current ? openOffset : 0;
        const next = base + g.dx;
        if (next > 0) {
          // Apple Notes style right-swipe resistance for quick Pin
          translateX.setValue(inTrash ? next * 0.12 : Math.min(82, next * 0.55));
        } else if (next < openOffset) {
          const over = next - openOffset;
          translateX.setValue(openOffset + over * 0.25);
        } else {
          translateX.setValue(next);
        }
      },
      onPanResponderRelease: (_, g) => {
        if (!inTrash && !isOpenRef.current && g.dx > 68) {
          closeSwipe();
          onTogglePin();
          return;
        }
        const projected = (isOpenRef.current ? openOffset : 0) + g.dx + g.vx * 80;
        if (projected < openOffset * 0.45) {
          isOpenRef.current = true;
          Animated.spring(translateX, {
            toValue: openOffset,
            damping: 24,
            stiffness: 280,
            mass: 0.85,
            useNativeDriver: true,
          }).start();
        } else {
          closeSwipe();
        }
      },
    })
  ).current;

  const excerpt = note.locked
    ? "Nota protegida no cofre"
    : buildExcerpt(note.raw_body, note.title);
  const stats = note.locked ? null : countNoteStats(note.raw_body);
  const calParts = note.calendar_date ? formatCalendarDateParts(note.calendar_date) : null;

  // Hide swipe actions completely when resting at 0px to prevent 1px blue/red edge bleed
  const actionsOpacity = translateX.interpolate({
    inputRange: [-28, -4, 0],
    outputRange: [1, 0.35, 0],
    extrapolate: "clamp",
  });
  const actionsScale = translateX.interpolate({
    inputRange: [openOffset, -28, 0],
    outputRange: [1, 0.86, 0.72],
    extrapolate: "clamp",
  });

  return (
    <View
      style={[
        styles.rowWrapper,
        isFirst && styles.rowFirst,
        isLast && styles.rowLast,
        { backgroundColor: tokens.surface },
      ]}
    >
      {/* Underlying Swipe Actions (fades & scales in cleanly on swipe — zero resting edge bleed) */}
      <Animated.View
        style={[
          styles.swipeActionsTray,
          { opacity: actionsOpacity },
        ]}
      >
        {!inTrash && (
          <Pressable
            onPress={() => {
              closeSwipe();
              onTogglePin();
            }}
            accessibilityLabel={note.pinned ? "Desafixar nota" : "Fixar nota"}
            style={styles.swipeActionBtn}
          >
            <Animated.View
              style={[
                styles.swipeIconPill,
                {
                  backgroundColor: tokens.accentSoft,
                  transform: [{ scale: actionsScale }],
                },
              ]}
            >
              <Ionicons
                name={note.pinned ? "bookmark-outline" : "bookmark"}
                size={18}
                color={tokens.accent}
              />
            </Animated.View>
            <Text style={[styles.swipeActionText, { color: tokens.accent }]}>
              {note.pinned ? "Soltar" : "Fixar"}
            </Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => {
            closeSwipe();
            onTrashOrRestore();
          }}
          accessibilityLabel={inTrash ? "Restaurar nota" : "Mover para lixeira"}
          style={styles.swipeActionBtn}
        >
          <Animated.View
            style={[
              styles.swipeIconPill,
              {
                backgroundColor: inTrash ? tokens.okSoft : tokens.dangerSoft,
                transform: [{ scale: actionsScale }],
              },
            ]}
          >
            <Ionicons
              name={inTrash ? "arrow-undo-outline" : "trash-outline"}
              size={18}
              color={inTrash ? tokens.ok : tokens.danger}
            />
          </Animated.View>
          <Text style={[styles.swipeActionText, { color: inTrash ? tokens.ok : tokens.danger }]}>
            {inTrash ? "Restaurar" : "Excluir"}
          </Text>
        </Pressable>
      </Animated.View>

      {/* Foreground Note Row */}
      <Animated.View
        {...panResponder.panHandlers}
        style={{ transform: [{ translateX }] }}
      >
        <Pressable
          onPress={() => {
            if (isOpenRef.current) {
              closeSwipe();
              return;
            }
            onPress();
          }}
          onLongPress={onLongPress}
          delayLongPress={280}
          style={({ pressed }) => [
            styles.rowForeground,
            isFirst && styles.rowFirst,
            isLast && styles.rowLast,
            {
              backgroundColor: pressed
                ? tokens.surfacePressed
                : selected
                  ? tokens.accentSoft
                  : tokens.surface,
            },
          ]}
        >
          {calParts ? (
            <View
              style={[
                styles.calBadgeSquare,
                {
                  backgroundColor: tokens.codeBg,
                  borderColor: tokens.border,
                },
              ]}
            >
              <Text style={[styles.calBadgeDay, { color: tokens.textPrimary }]}>
                {calParts.day}
              </Text>
              <Text style={[styles.calBadgeMonth, { color: tokens.textTertiary }]}>
                {calParts.monthShort}
              </Text>
            </View>
          ) : null}

          {multiSelectMode && (
            <View style={styles.selectCol}>
              <Ionicons
                name={selected ? "checkmark-circle" : "ellipse-outline"}
                size={21}
                color={selected ? tokens.accent : tokens.textTertiary}
              />
            </View>
          )}

          <View style={styles.rowTextBody}>
            <View style={styles.rowTitleLine}>
              <Text
                style={[styles.rowTitle, { color: tokens.textPrimary }]}
                numberOfLines={1}
              >
                {note.title || "Nota sem título"}
              </Text>

              <View style={styles.rowIndicators}>
                {note.pinned && !inTrash && (
                  <Ionicons name="pin" size={13} color={tokens.accent} />
                )}
                {note.favorite && (
                  <Ionicons name="star" size={13} color={tokens.warning} />
                )}
                {note.locked && (
                  <Ionicons name="lock-closed" size={13} color={tokens.textTertiary} />
                )}
              </View>
            </View>

            <View style={styles.rowSubLine}>
              <Text style={[styles.rowDate, { color: tokens.textTertiary }]}>
                {formatShortStamp(note.updated_at)}
              </Text>
              <Text
                style={[styles.rowExcerpt, { color: tokens.textSecondary }]}
                numberOfLines={1}
              >
                {excerpt}
              </Text>
            </View>

            {(note.folder || (stats && stats.tasksTotal > 0)) && (
              <View style={styles.rowMetaLine}>
                {note.folder ? (
                  <View style={styles.folderInlineTag}>
                    <Ionicons
                      name="folder-outline"
                      size={12}
                      color={tokens.textTertiary}
                    />
                    <Text
                      style={[styles.folderInlineText, { color: tokens.textTertiary }]}
                      numberOfLines={1}
                    >
                      {note.folder.replace(/\//g, " › ")}
                    </Text>
                  </View>
                ) : null}

                {stats && stats.tasksTotal > 0 ? (
                  <View style={styles.folderInlineTag}>
                    <Ionicons
                      name="checkbox-outline"
                      size={12}
                      color={stats.tasksOpen === 0 ? tokens.ok : tokens.textTertiary}
                    />
                    <Text
                      style={[
                        styles.folderInlineText,
                        {
                          color: stats.tasksOpen === 0 ? tokens.ok : tokens.textTertiary,
                          fontFamily: MONO_FONT,
                        },
                      ]}
                    >
                      {stats.tasksTotal - stats.tasksOpen}/{stats.tasksTotal}
                    </Text>
                  </View>
                ) : null}
              </View>
            )}
          </View>
        </Pressable>

        {!isLast && (
          <View
            style={[
              styles.rowHairline,
              {
                backgroundColor: tokens.separator,
                marginLeft: multiSelectMode ? 56 : 16,
              },
            ]}
          />
        )}
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  craftCard: {
    flex: 1,
    minHeight: 116,
    borderRadius: 14,
    borderCurve: "continuous",
    paddingVertical: 16,
    paddingHorizontal: 16,
    justifyContent: "space-between",
    overflow: "hidden",
  },
  calBadgeSquare: {
    width: 36,
    height: 38,
    borderRadius: 8,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 16,
    gap: 4,
  },
  calBadgeDay: {
    fontSize: 14,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    lineHeight: 16,
  },
  calBadgeMonth: {
    fontSize: 9,
    fontWeight: "600",
    lineHeight: 11,
  },
  craftCardTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 8,
  },
  craftCardTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  craftPreviewBlock: {
    gap: 4,
    marginBottom: 8,
  },
  craftPreviewLine: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  craftMiniTaskRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  craftCardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  craftMetaText: {
    fontSize: 11.5,
    fontWeight: "500",
    flexShrink: 1,
  },
  craftMetaMono: {
    fontSize: 11,
    fontFamily: MONO_FONT,
    fontVariant: ["tabular-nums"],
  },
  rowWrapper: {
    overflow: "hidden",
  },
  rowFirst: {
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    borderCurve: "continuous",
  },
  rowLast: {
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    borderCurve: "continuous",
  },
  swipeActionsTray: {
    position: "absolute",
    top: 0,
    right: 6,
    bottom: 0,
    left: 0,
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 8,
  },
  swipeActionBtn: {
    width: 64,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  swipeIconPill: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  swipeActionText: {
    fontSize: 11,
    fontWeight: "600",
  },
  rowForeground: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
    minHeight: 58,
  },
  rowColorDot: {
    width: 4,
    height: 28,
    borderRadius: 2,
    marginRight: 16,
  },
  selectCol: {
    width: 36,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  rowTextBody: {
    flex: 1,
    gap: 4,
  },
  rowTitleLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  rowTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  rowIndicators: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rowSubLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rowDate: {
    fontSize: 13,
    fontVariant: ["tabular-nums"],
  },
  rowExcerpt: {
    flex: 1,
    fontSize: 14,
  },
  rowMetaLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginTop: 4,
  },
  folderInlineTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  folderInlineText: {
    fontSize: 12,
    fontWeight: "500",
  },
  rowHairline: {
    height: StyleSheet.hairlineWidth,
  },
});
