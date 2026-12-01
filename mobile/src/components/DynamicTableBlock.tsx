import React, { useMemo, useRef, useState } from "react";
import {
  Alert,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LETTER_COLORS, MONO_FONT, ThemeTokens } from "../theme";
import { BottomSheetModal, SegmentedControl } from "./LiquidGlass";

export type TableStyleId = "minimal" | "striped" | "grid";
export type TableAccentId = "" | "blue" | "emerald" | "amber" | "rose" | "violet";

export interface TableBlockData {
  headers: string[];
  rows: string[][];
  colWidths?: number[];
  style?: TableStyleId;
  accent?: TableAccentId;
  cellColors?: Record<string, string>; // key: "r:c" (r=-1 for header) -> bg color key
  cellTextColors?: Record<string, string>; // key: "r:c" -> hex
}

const CELL_BG_PRESETS: readonly { id: string; label: string; light: string; dark: string; dot: string }[] = [
  { id: "", label: "Padrão", light: "", dark: "", dot: "transparent" },
  { id: "blue", label: "Azul", light: "rgba(37,99,235,0.12)", dark: "rgba(96,165,250,0.18)", dot: "#2563EB" },
  { id: "emerald", label: "Verde", light: "rgba(5,150,105,0.12)", dark: "rgba(52,211,153,0.18)", dot: "#059669" },
  { id: "amber", label: "Âmbar", light: "rgba(217,119,6,0.14)", dark: "rgba(251,191,36,0.18)", dot: "#D97706" },
  { id: "rose", label: "Rosa", light: "rgba(225,29,72,0.12)", dark: "rgba(251,113,133,0.18)", dot: "#E11D48" },
  { id: "violet", label: "Roxo", light: "rgba(124,58,237,0.12)", dark: "rgba(167,139,250,0.18)", dot: "#7C3AED" },
  { id: "gray", label: "Cinza", light: "rgba(113,113,122,0.12)", dark: "rgba(161,161,170,0.18)", dot: "#71717A" },
];

function resolveCellBg(id: string | undefined, dark: boolean): string | null {
  if (!id) return null;
  const found = CELL_BG_PRESETS.find((c) => c.id === id);
  if (!found) return null;
  return (dark ? found.dark : found.light) || null;
}

function getHeaderAccent(accent: TableAccentId | undefined, dark: boolean) {
  switch (accent) {
    case "blue":
      return { bg: dark ? "rgba(59,130,246,0.20)" : "rgba(37,99,235,0.11)", fg: dark ? "#93C5FD" : "#1D4ED8" };
    case "emerald":
      return { bg: dark ? "rgba(16,185,129,0.20)" : "rgba(5,150,105,0.11)", fg: dark ? "#6EE7B7" : "#047857" };
    case "amber":
      return { bg: dark ? "rgba(245,158,11,0.20)" : "rgba(217,119,6,0.12)", fg: dark ? "#FCD34D" : "#B45309" };
    case "rose":
      return { bg: dark ? "rgba(244,63,94,0.20)" : "rgba(225,29,72,0.11)", fg: dark ? "#FDA4AF" : "#BE123C" };
    case "violet":
      return { bg: dark ? "rgba(139,92,246,0.20)" : "rgba(124,58,237,0.11)", fg: dark ? "#C4B5FD" : "#6D28D9" };
    default:
      return null;
  }
}

function hapticLight() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function ColumnResizeHandle({
  colIdx,
  currentWidth,
  tokens,
  onResize,
}: {
  colIdx: number;
  currentWidth: number;
  tokens: ThemeTokens;
  onResize: (colIdx: number, nextWidth: number) => void;
}) {
  const startWRef = useRef(currentWidth);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 3,
        onPanResponderGrant: () => {
          startWRef.current = currentWidth;
          hapticLight();
        },
        onPanResponderMove: (_, g) => {
          const next = Math.max(76, Math.min(240, Math.round(startWRef.current + g.dx)));
          onResize(colIdx, next);
        },
      }),
    [colIdx, currentWidth, onResize]
  );

  return (
    <View
      {...pan.panHandlers}
      hitSlop={{ left: 6, right: 6, top: 4, bottom: 4 }}
      style={styles.colResizeHit}
    >
      <View style={[styles.colResizeBar, { backgroundColor: tokens.border }]} />
    </View>
  );
}

function RowDragHandle({
  rowIdx,
  rowCount,
  selected,
  tokens,
  onSelect,
  onMoveRow,
  onLongPressEdit,
}: {
  rowIdx: number;
  rowCount: number;
  selected: boolean;
  tokens: ThemeTokens;
  onSelect: () => void;
  onMoveRow: (fromIdx: number, toIdx: number) => void;
  onLongPressEdit: () => void;
}) {
  const movedRef = useRef(false);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 14 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderGrant: () => {
          movedRef.current = false;
          hapticLight();
        },
        onPanResponderMove: (_, g) => {
          if (movedRef.current) return;
          if (g.dy > 28 && rowIdx < rowCount - 1) {
            movedRef.current = true;
            hapticLight();
            onMoveRow(rowIdx, rowIdx + 1);
          } else if (g.dy < -28 && rowIdx > 0) {
            movedRef.current = true;
            hapticLight();
            onMoveRow(rowIdx, rowIdx - 1);
          }
        },
      }),
    [rowIdx, rowCount, onMoveRow]
  );

  return (
    <View {...pan.panHandlers}>
      <Pressable
        onPress={onSelect}
        onLongPress={() => {
          hapticLight();
          onSelect();
          onLongPressEdit();
        }}
        delayLongPress={260}
        style={[
          styles.rowHandleCell,
          {
            backgroundColor: selected ? tokens.accentSoft : tokens.codeBg,
            borderRightColor: tokens.separator,
          },
        ]}
      >
        <Text
          style={[
            styles.rowHandleNum,
            { color: selected ? tokens.accent : tokens.textTertiary },
          ]}
        >
          {rowIdx + 1}
        </Text>
      </Pressable>
    </View>
  );
}

export function DynamicTableBlock({
  data,
  tokens,
  reduceMotion,
  bottomInset,
  editable = true,
  onChange,
  onDelete,
  onFocusCell,
}: {
  data: TableBlockData;
  tokens: ThemeTokens;
  reduceMotion: boolean;
  bottomInset: number;
  editable?: boolean;
  onChange: (next: TableBlockData) => void;
  onDelete: () => void;
  onFocusCell?: (r: number, c: number) => void;
}) {
  const [selectedCell, setSelectedCell] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const [sheetOpen, setSheetOpen] = useState(false);

  const headers = data.headers;
  const rows = data.rows;
  const styleId: TableStyleId = data.style || "grid";
  const accentId: TableAccentId = data.accent ?? "blue";
  const colWidths = useMemo(
    () => headers.map((_, idx) => data.colWidths?.[idx] || 112),
    [headers, data.colWidths]
  );
  const headerAccent = getHeaderAccent(accentId, tokens.dark);

  const cellKey = `${selectedCell.r}:${selectedCell.c}`;
  const currentCellBg = data.cellColors?.[cellKey] || "";
  const currentCellFg = data.cellTextColors?.[cellKey] || "";

  const handleResizeCol = (colIdx: number, nextW: number) => {
    const nextWidths = [...colWidths];
    nextWidths[colIdx] = nextW;
    onChange({ ...data, colWidths: nextWidths });
  };

  const addRow = () => {
    hapticLight();
    onChange({ ...data, rows: [...rows, headers.map(() => "")] });
  };

  const addColumn = () => {
    hapticLight();
    onChange({
      ...data,
      headers: [...headers, `Col ${headers.length + 1}`],
      rows: rows.map((r) => [...r, ""]),
      colWidths: [...colWidths, 112],
    });
  };

  const moveRow = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= rows.length || fromIdx === toIdx) return;
    const nextRows = [...rows];
    const [moved] = nextRows.splice(fromIdx, 1);
    nextRows.splice(toIdx, 0, moved);
    setSelectedCell((prev) => ({ ...prev, r: toIdx }));
    onChange({ ...data, rows: nextRows });
  };

  const moveCol = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= headers.length || fromIdx === toIdx) return;
    const swapArr = <T,>(arr: T[]) => {
      const next = [...arr];
      const [item] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, item);
      return next;
    };
    setSelectedCell((prev) => ({ ...prev, c: toIdx }));
    onChange({
      ...data,
      headers: swapArr(headers),
      rows: rows.map((r) => swapArr(r)),
      colWidths: swapArr(colWidths),
    });
  };

  const removeSelectedRow = () => {
    if (rows.length <= 1) return;
    const targetR = Math.max(0, Math.min(rows.length - 1, selectedCell.r));
    const nextRows = rows.filter((_, i) => i !== targetR);
    setSelectedCell({ r: Math.max(0, targetR - 1), c: selectedCell.c });
    onChange({ ...data, rows: nextRows });
  };

  const removeSelectedCol = () => {
    if (headers.length <= 1) return;
    const targetC = Math.max(0, Math.min(headers.length - 1, selectedCell.c));
    setSelectedCell({ r: selectedCell.r, c: Math.max(0, targetC - 1) });
    onChange({
      ...data,
      headers: headers.filter((_, i) => i !== targetC),
      rows: rows.map((r) => r.filter((_, i) => i !== targetC)),
      colWidths: colWidths.filter((_, i) => i !== targetC),
    });
  };

  const confirmDeleteTable = () => {
    setSheetOpen(false);
    Alert.alert("Excluir tabela?", "A tabela será removida desta nota.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () => {
          hapticLight();
          onDelete();
        },
      },
    ]);
  };

  return (
    <View style={[styles.tableOuter, { borderColor: tokens.border, backgroundColor: tokens.surface }]}>
      <View style={styles.tableBodyRow}>
        {/* Horizontally scrollable grid */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tableScroll}>
          <View>
            {/* Header Row with Corner Menu Handle + Resizable Columns */}
            <View
              style={[
                styles.gridRow,
                {
                  backgroundColor: headerAccent ? headerAccent.bg : tokens.codeBg,
                  borderBottomColor: tokens.separator,
                },
              ]}
            >
              <Pressable
                onPress={() => {
                  hapticLight();
                  setSheetOpen(true);
                }}
                onLongPress={() => {
                  hapticLight();
                  setSheetOpen(true);
                }}
                accessibilityLabel="Opções da tabela"
                style={[styles.cornerCell, { borderRightColor: tokens.separator }]}
              >
                <Ionicons name="ellipsis-horizontal" size={14} color={tokens.accent} />
              </Pressable>

              {headers.map((h, cIdx) => {
                const isSel = selectedCell.r === -1 && selectedCell.c === cIdx;
                const customBg = resolveCellBg(data.cellColors?.[`-1:${cIdx}`], tokens.dark);
                const customFg = data.cellTextColors?.[`-1:${cIdx}`];
                return (
                  <View
                    key={`h-${cIdx}`}
                    style={[
                      styles.cellWrap,
                      {
                        width: colWidths[cIdx],
                        backgroundColor: customBg || "transparent",
                        borderRightWidth: styleId === "grid" ? StyleSheet.hairlineWidth : 0,
                        borderRightColor: tokens.separator,
                        borderWidth: isSel ? 1.5 : 0,
                        borderColor: isSel ? tokens.accent : "transparent",
                      },
                    ]}
                  >
                    <TextInput
                      value={h}
                      editable={editable}
                      onFocus={() => {
                        setSelectedCell({ r: -1, c: cIdx });
                        onFocusCell?.(-1, cIdx);
                      }}
                      onChangeText={(val) => {
                        const nh = [...headers];
                        nh[cIdx] = val;
                        onChange({ ...data, headers: nh });
                      }}
                      placeholder={`Col ${cIdx + 1}`}
                      placeholderTextColor={tokens.textTertiary}
                      style={[
                        styles.cellInput,
                        styles.headerInput,
                        { color: customFg || (headerAccent ? headerAccent.fg : tokens.textPrimary) },
                      ]}
                    />
                    {editable && (
                      <ColumnResizeHandle
                        colIdx={cIdx}
                        currentWidth={colWidths[cIdx]}
                        tokens={tokens}
                        onResize={handleResizeCol}
                      />
                    )}
                  </View>
                );
              })}
            </View>

            {/* Data Rows with Drag-to-Reorder Handle on Left */}
            {rows.map((row, rIdx) => (
              <View
                key={`r-${rIdx}`}
                style={[
                  styles.gridRow,
                  {
                    backgroundColor:
                      styleId === "striped" && rIdx % 2 === 1 ? tokens.codeBg : "transparent",
                    borderBottomColor: tokens.separator,
                    borderBottomWidth: rIdx === rows.length - 1 ? 0 : StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <RowDragHandle
                  rowIdx={rIdx}
                  rowCount={rows.length}
                  selected={selectedCell.r === rIdx}
                  tokens={tokens}
                  onSelect={() => setSelectedCell({ r: rIdx, c: selectedCell.c })}
                  onMoveRow={moveRow}
                  onLongPressEdit={() => setSheetOpen(true)}
                />

                {headers.map((_, cIdx) => {
                  const isSel = selectedCell.r === rIdx && selectedCell.c === cIdx;
                  const customBg = resolveCellBg(data.cellColors?.[`${rIdx}:${cIdx}`], tokens.dark);
                  const customFg = data.cellTextColors?.[`${rIdx}:${cIdx}`];
                  return (
                    <Pressable
                      key={`c-${rIdx}-${cIdx}`}
                      onLongPress={() => {
                        hapticLight();
                        setSelectedCell({ r: rIdx, c: cIdx });
                        setSheetOpen(true);
                      }}
                      delayLongPress={320}
                      style={[
                        styles.cellWrap,
                        {
                          width: colWidths[cIdx],
                          backgroundColor: customBg || "transparent",
                          borderRightWidth: styleId === "grid" ? StyleSheet.hairlineWidth : 0,
                          borderRightColor: tokens.separator,
                          borderWidth: isSel ? 1.5 : 0,
                          borderColor: isSel ? tokens.accent : "transparent",
                        },
                      ]}
                    >
                      <TextInput
                        value={row[cIdx] || ""}
                        editable={editable}
                        onFocus={() => {
                          setSelectedCell({ r: rIdx, c: cIdx });
                          onFocusCell?.(rIdx, cIdx);
                        }}
                        onChangeText={(val) => {
                          const nextRows = rows.map((r, ri) =>
                            ri === rIdx ? r.map((c, ci) => (ci === cIdx ? val : c)) : r
                          );
                          onChange({ ...data, rows: nextRows });
                        }}
                        placeholder="—"
                        placeholderTextColor={tokens.textTertiary}
                        style={[
                          styles.cellInput,
                          { color: customFg || tokens.textPrimary },
                        ]}
                      />
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </ScrollView>

        {/* Right Extremity: + Add Column */}
        {editable && (
          <Pressable
            onPress={addColumn}
            accessibilityLabel="Adicionar coluna"
            style={({ pressed }) => [
              styles.addColEdgeBtn,
              {
                borderLeftColor: tokens.separator,
                backgroundColor: pressed ? tokens.surfacePressed : tokens.codeBg,
              },
            ]}
          >
            <Ionicons name="add" size={16} color={tokens.textSecondary} />
          </Pressable>
        )}
      </View>

      {/* Bottom Extremity: + Add Row */}
      {editable && (
        <Pressable
          onPress={addRow}
          accessibilityLabel="Adicionar linha"
          style={({ pressed }) => [
            styles.addRowEdgeBtn,
            {
              borderTopColor: tokens.separator,
              backgroundColor: pressed ? tokens.surfacePressed : tokens.codeBg,
            },
          ]}
        >
          <Ionicons name="add" size={15} color={tokens.textSecondary} />
          <Text style={[styles.addRowEdgeLabel, { color: tokens.textSecondary }]}>Nova linha</Text>
        </Pressable>
      )}

      {/* Full Fade-In Table Editor Sheet (Sheets/Docs style) */}
      <BottomSheetModal
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={`Planilha · ${selectedCell.r === -1 ? "Cabeçalho" : `Linha ${selectedCell.r + 1}`}, Col ${selectedCell.c + 1}`}
        tokens={tokens}
        reduceMotion={reduceMotion}
        bottomInset={bottomInset}
      >
        <ScrollView style={{ maxHeight: 500 }} contentContainerStyle={styles.sheetBody}>
          {/* Cell Background Color */}
          <Text style={[styles.sheetLabel, { color: tokens.textSecondary }]}>Cor da célula</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swatchRow}>
            {CELL_BG_PRESETS.map((c) => {
              const active = currentCellBg === c.id;
              return (
                <Pressable
                  key={c.id || "none"}
                  onPress={() => {
                    hapticLight();
                    const nextMap = { ...(data.cellColors || {}) };
                    if (!c.id) delete nextMap[cellKey];
                    else nextMap[cellKey] = c.id;
                    onChange({ ...data, cellColors: nextMap });
                  }}
                  style={[
                    styles.swatchPill,
                    {
                      backgroundColor: active ? tokens.accentSoft : tokens.surface,
                      borderColor: active ? tokens.accent : tokens.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.swatchDot,
                      {
                        backgroundColor: c.dot === "transparent" ? tokens.stageBg : c.dot,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: tokens.border,
                      },
                    ]}
                  />
                  <Text style={[styles.swatchText, { color: tokens.textPrimary }]}>{c.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Cell Text Color */}
          <Text style={[styles.sheetLabel, { color: tokens.textSecondary }]}>Cor do texto na célula</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swatchRow}>
            {LETTER_COLORS.map((c) => {
              const active = currentCellFg === c.hex;
              return (
                <Pressable
                  key={c.label}
                  onPress={() => {
                    hapticLight();
                    const nextMap = { ...(data.cellTextColors || {}) };
                    if (!c.hex) delete nextMap[cellKey];
                    else nextMap[cellKey] = c.hex;
                    onChange({ ...data, cellTextColors: nextMap });
                  }}
                  style={[
                    styles.swatchPill,
                    {
                      backgroundColor: active ? tokens.accentSoft : tokens.surface,
                      borderColor: active ? tokens.accent : tokens.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 13, fontWeight: "700", color: c.hex || tokens.textPrimary }}>A</Text>
                  <Text style={[styles.swatchText, { color: tokens.textPrimary }]}>{c.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Table Style */}
          <Text style={[styles.sheetLabel, { color: tokens.textSecondary }]}>Estilo da tabela</Text>
          <SegmentedControl<TableStyleId>
            tokens={tokens}
            value={styleId}
            onChange={(next) => {
              hapticLight();
              onChange({ ...data, style: next });
            }}
            options={[
              { id: "minimal", label: "Minimal" },
              { id: "striped", label: "Zebra" },
              { id: "grid", label: "Grade" },
            ]}
          />

          {/* Header Accent Color */}
          <Text style={[styles.sheetLabel, { color: tokens.textSecondary }]}>Cor do cabeçalho</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swatchRow}>
            {(
              [
                { id: "", label: "Neutro", dot: "#71717A" },
                { id: "blue", label: "Azul", dot: "#2563EB" },
                { id: "emerald", label: "Verde", dot: "#059669" },
                { id: "amber", label: "Âmbar", dot: "#D97706" },
                { id: "rose", label: "Rosa", dot: "#E11D48" },
                { id: "violet", label: "Roxo", dot: "#7C3AED" },
              ] as const
            ).map((acc) => {
              const active = accentId === acc.id;
              return (
                <Pressable
                  key={acc.id || "neutral"}
                  onPress={() => {
                    hapticLight();
                    onChange({ ...data, accent: acc.id });
                  }}
                  style={[
                    styles.swatchPill,
                    {
                      backgroundColor: active ? tokens.accentSoft : tokens.surface,
                      borderColor: active ? tokens.accent : tokens.border,
                    },
                  ]}
                >
                  <View style={[styles.swatchDot, { backgroundColor: acc.dot }]} />
                  <Text style={[styles.swatchText, { color: tokens.textPrimary }]}>{acc.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Column Width & Reorder Controls */}
          <Text style={[styles.sheetLabel, { color: tokens.textSecondary }]}>
            Coluna {selectedCell.c + 1} ({colWidths[selectedCell.c] || 112}px) & Ordenação
          </Text>
          <View style={styles.actionsGrid}>
            <Pressable
              onPress={() => handleResizeCol(selectedCell.c, Math.max(76, (colWidths[selectedCell.c] || 112) - 20))}
              style={[styles.gridActBtn, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
            >
              <Text style={[styles.gridActText, { color: tokens.textPrimary }]}>Estreitar</Text>
            </Pressable>
            <Pressable
              onPress={() => handleResizeCol(selectedCell.c, Math.min(240, (colWidths[selectedCell.c] || 112) + 20))}
              style={[styles.gridActBtn, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
            >
              <Text style={[styles.gridActText, { color: tokens.textPrimary }]}>Alargar</Text>
            </Pressable>
            <Pressable
              onPress={() => moveCol(selectedCell.c, selectedCell.c - 1)}
              style={[styles.gridActBtn, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
            >
              <Text style={[styles.gridActText, { color: tokens.textPrimary }]}>Col ←</Text>
            </Pressable>
            <Pressable
              onPress={() => moveCol(selectedCell.c, selectedCell.c + 1)}
              style={[styles.gridActBtn, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
            >
              <Text style={[styles.gridActText, { color: tokens.textPrimary }]}>Col →</Text>
            </Pressable>
            {selectedCell.r >= 0 && (
              <>
                <Pressable
                  onPress={() => moveRow(selectedCell.r, selectedCell.r - 1)}
                  style={[styles.gridActBtn, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
                >
                  <Text style={[styles.gridActText, { color: tokens.textPrimary }]}>Linha ↑</Text>
                </Pressable>
                <Pressable
                  onPress={() => moveRow(selectedCell.r, selectedCell.r + 1)}
                  style={[styles.gridActBtn, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
                >
                  <Text style={[styles.gridActText, { color: tokens.textPrimary }]}>Linha ↓</Text>
                </Pressable>
              </>
            )}
          </View>

          {/* Remove Row / Col / Delete Table */}
          <View style={styles.actionsGrid}>
            <Pressable
              onPress={removeSelectedRow}
              style={[styles.gridActBtn, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
            >
              <Text style={[styles.gridActText, { color: tokens.textSecondary }]}>Remover linha</Text>
            </Pressable>
            <Pressable
              onPress={removeSelectedCol}
              style={[styles.gridActBtn, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
            >
              <Text style={[styles.gridActText, { color: tokens.textSecondary }]}>Remover coluna</Text>
            </Pressable>
          </View>

          <Pressable
            onPress={confirmDeleteTable}
            style={[styles.deleteTableBtn, { backgroundColor: tokens.dangerSoft }]}
          >
            <Ionicons name="trash-outline" size={17} color={tokens.danger} />
            <Text style={[styles.deleteTableText, { color: tokens.danger }]}>Excluir tabela</Text>
          </Pressable>
        </ScrollView>
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  tableOuter: {
    borderRadius: 12,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    marginVertical: 8,
  },
  tableBodyRow: {
    flexDirection: "row",
  },
  tableScroll: {
    flex: 1,
  },
  gridRow: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 38,
  },
  cornerCell: {
    width: 30,
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  rowHandleCell: {
    width: 30,
    minHeight: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  rowHandleNum: {
    fontSize: 11,
    fontFamily: MONO_FONT,
    fontWeight: "600",
  },
  cellWrap: {
    flexDirection: "row",
    alignItems: "center",
    position: "relative",
  },
  cellInput: {
    flex: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
    fontSize: 13.5,
  },
  headerInput: {
    fontWeight: "600",
  },
  colResizeHit: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  colResizeBar: {
    width: 2,
    height: 16,
    borderRadius: 1,
  },
  addColEdgeBtn: {
    width: 30,
    borderLeftWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  addRowEdgeBtn: {
    height: 30,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  addRowEdgeLabel: {
    fontSize: 12,
    fontWeight: "500",
  },
  sheetBody: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 8,
  },
  sheetLabel: {
    fontSize: 12.5,
    fontWeight: "500",
    marginTop: 4,
  },
  swatchRow: {
    flexDirection: "row",
    gap: 8,
  },
  swatchPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 34,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  swatchDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  swatchText: {
    fontSize: 13,
    fontWeight: "500",
  },
  actionsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  gridActBtn: {
    height: 34,
    paddingHorizontal: 16,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  gridActText: {
    fontSize: 13,
    fontWeight: "500",
  },
  deleteTableBtn: {
    marginTop: 4,
    height: 44,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  deleteTableText: {
    fontSize: 15,
    fontWeight: "600",
  },
});
