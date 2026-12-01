import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  Keyboard,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import {
  countNoteStats,
  formatCalendarDateLong,
  StoredNoteRecord,
} from "../storageAndSync";
import {
  BackdropColorId,
  BackdropTextureId,
  EditorFontId,
  LETTER_COLORS,
  LineSpacingId,
  MONO_FONT,
  PaperColorId,
  PaperTextureId,
  PaperWidthId,
  resolveBackdropColor,
  resolveEditorFontFamily,
  resolvePaperColor,
  ThemeTokens,
} from "../theme";
import {
  BottomSheetModal,
  LiquidGlassCapsule,
  PaperSurfaceTexture,
  TranslucentBar,
} from "./LiquidGlass";
import {
  DynamicTableBlock,
  TableAccentId,
  TableBlockData,
  TableStyleId,
} from "./DynamicTableBlock";
import { formatShortStamp } from "./NoteCollectionViews";

export interface NotePaperPatch {
  paperColor?: PaperColorId;
  paperTexture?: PaperTextureId;
  paperWidth?: PaperWidthId;
  backdropColor?: BackdropColorId;
  backdropTexture?: BackdropTextureId;
  textColor?: string;
}

interface CraftEditorProps {
  note: StoredNoteRecord;
  unlocked: boolean;
  backLabel: string;
  editorTitle: string;
  editorBody: string;
  autoFocusTitle?: boolean;
  editorFont: EditorFontId;
  lineSpacing: LineSpacingId;
  defaultPaperColor?: PaperColorId;
  defaultPaperTexture?: PaperTextureId;
  defaultPaperWidth?: PaperWidthId;
  defaultBackdropColor?: BackdropColorId;
  defaultBackdropTexture?: BackdropTextureId;
  tokens: ThemeTokens;
  reduceTransparency: boolean;
  reduceMotion: boolean;
  bottomInset: number;
  unlockInput: string;
  unlockError: string | null;
  onChangeUnlockInput: (v: string) => void;
  onSubmitUnlock: () => void;
  onChangeTitle: (v: string) => void;
  onChangeBody: (v: string) => void;
  onSaveNow?: () => void;
  onBack: () => void;
  onOpenFolderPicker: () => void;
  onToggleFlag: (field: "pinned" | "favorite" | "trashed") => void;
  onToggleLock: () => void;
  onDeletePermanent: () => void;
  onChangeNotePaper: (patch: NotePaperPatch) => void;
}

type BlockKind = "text" | "h1" | "h2" | "task" | "bullet" | "quote" | "table";

interface TextSpan {
  text: string;
  color?: string;
}

interface EditorBlock {
  id: string;
  kind: BlockKind;
  text: string;
  spans?: TextSpan[];
  checked?: boolean;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  headers?: string[];
  rows?: string[][];
  colWidths?: number[];
  tableStyle?: TableStyleId;
  tableAccent?: TableAccentId;
  cellColors?: Record<string, string>;
  cellTextColors?: Record<string, string>;
}

let blockUid = 1;
function nextBlockId() {
  blockUid += 1;
  return `blk_${blockUid}`;
}

function hapticLight() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function normalizeSpans(rawSpans: TextSpan[]): TextSpan[] | undefined {
  const merged: TextSpan[] = [];
  for (const seg of rawSpans) {
    if (!seg.text) continue;
    const color = seg.color || undefined;
    const prev = merged[merged.length - 1];
    if (prev && (prev.color || undefined) === color) {
      prev.text += seg.text;
    } else {
      merged.push(color ? { text: seg.text, color } : { text: seg.text });
    }
  }
  if (!merged.some((s) => Boolean(s.color))) return undefined;
  return merged;
}

function parseInlineSpans(raw: string): { text: string; spans?: TextSpan[] } {
  const spanRe = /<span\b[^>]*style\s*=\s*["'][^"']*color\s*:\s*([^;"']+)[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi;
  const parsed: TextSpan[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = spanRe.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      parsed.push({ text: raw.slice(lastIndex, match.index).replace(/<\/?span[^>]*>/gi, "") });
    }
    const color = match[1].trim();
    const inner = match[2].replace(/<\/?span[^>]*>/gi, "");
    if (inner) {
      parsed.push({ text: inner, color: color || undefined });
    }
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < raw.length) {
    parsed.push({ text: raw.slice(lastIndex).replace(/<\/?span[^>]*>/gi, "") });
  }
  const spans = normalizeSpans(parsed);
  const text = parsed.map((s) => s.text).join("");
  return { text, spans };
}

function sliceSpans(spans: TextSpan[] | undefined, fullText: string, start: number, end: number): TextSpan[] | undefined {
  const s = Math.max(0, Math.min(fullText.length, start));
  const e = Math.max(s, Math.min(fullText.length, end));
  if (s === e) return undefined;
  if (!spans || spans.length === 0) return undefined;
  const out: TextSpan[] = [];
  let cursor = 0;
  for (const seg of spans) {
    const segEnd = cursor + seg.text.length;
    if (segEnd > s && cursor < e) {
      const part = seg.text.slice(Math.max(0, s - cursor), Math.min(seg.text.length, e - cursor));
      if (part) out.push(seg.color ? { text: part, color: seg.color } : { text: part });
    }
    cursor = segEnd;
    if (cursor >= e) break;
  }
  return normalizeSpans(out);
}

function getColorAtOffset(spans: TextSpan[] | undefined, offset: number): string | undefined {
  if (!spans || spans.length === 0) return undefined;
  let cursor = 0;
  for (const seg of spans) {
    const segEnd = cursor + seg.text.length;
    if (offset >= cursor && offset < segEnd) {
      return seg.color;
    }
    cursor = segEnd;
  }
  return undefined;
}

function applyTextEditToSpans(
  oldText: string,
  oldSpans: TextSpan[] | undefined,
  newText: string
): TextSpan[] | undefined {
  if (!oldSpans || !oldSpans.some((s) => Boolean(s.color)) || !newText) {
    return undefined;
  }
  let prefix = 0;
  const minLen = Math.min(oldText.length, newText.length);
  while (prefix < minLen && oldText[prefix] === newText[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < oldText.length - prefix &&
    suffix < newText.length - prefix &&
    oldText[oldText.length - 1 - suffix] === newText[newText.length - 1 - suffix]
  ) {
    suffix++;
  }
  const before = sliceSpans(oldSpans, oldText, 0, prefix) ?? (prefix > 0 ? [{ text: newText.slice(0, prefix) }] : []);
  const insertedText = newText.slice(prefix, newText.length - suffix);
  const after =
    suffix > 0
      ? sliceSpans(oldSpans, oldText, oldText.length - suffix, oldText.length) ?? [
          { text: newText.slice(newText.length - suffix) },
        ]
      : [];
  const insertColor = prefix > 0 ? getColorAtOffset(oldSpans, prefix - 1) : getColorAtOffset(oldSpans, 0);
  const combined: TextSpan[] = [
    ...before,
    ...(insertedText ? [insertColor ? { text: insertedText, color: insertColor } : { text: insertedText }] : []),
    ...after,
  ];
  return normalizeSpans(combined);
}

function applyColorToSpanRange(
  fullText: string,
  currentSpans: TextSpan[] | undefined,
  start: number,
  end: number,
  color: string
): TextSpan[] | undefined {
  const s = Math.max(0, Math.min(fullText.length, start));
  const e = Math.max(s, Math.min(fullText.length, end));
  if (s >= e) return currentSpans;
  const base = currentSpans && currentSpans.length > 0 ? currentSpans : [{ text: fullText }];
  const out: TextSpan[] = [];
  let cursor = 0;
  for (const seg of base) {
    const segEnd = cursor + seg.text.length;
    if (segEnd <= s || cursor >= e) {
      out.push(seg.color ? { text: seg.text, color: seg.color } : { text: seg.text });
    } else {
      if (cursor < s) {
        const pre = seg.text.slice(0, s - cursor);
        out.push(seg.color ? { text: pre, color: seg.color } : { text: pre });
      }
      const midStart = Math.max(0, s - cursor);
      const midEnd = Math.min(seg.text.length, e - cursor);
      const mid = seg.text.slice(midStart, midEnd);
      if (mid) {
        out.push(color ? { text: mid, color } : { text: mid });
      }
      if (segEnd > e) {
        const post = seg.text.slice(e - cursor);
        out.push(seg.color ? { text: post, color: seg.color } : { text: post });
      }
    }
    cursor = segEnd;
  }
  return normalizeSpans(out);
}

function getUniformRangeColor(
  fullText: string,
  spans: TextSpan[] | undefined,
  start: number,
  end: number
): string {
  if (!spans || spans.length === 0 || !fullText) return "";
  const s = Math.max(0, Math.min(fullText.length, start));
  const e = Math.max(s, Math.min(fullText.length, end));
  if (s >= e) return "";
  const sliced = sliceSpans(spans, fullText, s, e);
  if (!sliced || sliced.length !== 1) return "";
  return sliced[0].color || "";
}

function stripInlineFormatting(raw: string): {
  text: string;
  spans?: TextSpan[];
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
} {
  let s = raw;
  let bold = false;
  let italic = false;
  let underline = false;
  let strike = false;

  // Iteratively unwrap outer inline markers cleanly so zero Markdown shows in editor
  let changed = true;
  while (changed) {
    changed = false;
    const t = s.trim();
    if (t.startsWith("**") && t.endsWith("**") && t.length > 4) {
      bold = true;
      s = t.slice(2, -2);
      changed = true;
    } else if (t.startsWith("~~") && t.endsWith("~~") && t.length > 4) {
      strike = true;
      s = t.slice(2, -2);
      changed = true;
    } else if (t.startsWith("<u>") && t.endsWith("</u>") && t.length > 7) {
      underline = true;
      s = t.slice(3, -4);
      changed = true;
    } else if (t.startsWith("*") && t.endsWith("*") && !t.startsWith("**") && t.length > 2) {
      italic = true;
      s = t.slice(1, -1);
      changed = true;
    }
  }

  const { text, spans } = parseInlineSpans(s);
  return { text, spans, bold, italic, underline, strike };
}

function parseMarkdownToBlocks(body: string): EditorBlock[] {
  const lines = (body || "").split(/\r?\n/);
  const blocks: EditorBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Detect Markdown table block
    if (
      i < lines.length - 1 &&
      trimmed.includes("|") &&
      /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(lines[i + 1].trim())
    ) {
      const splitRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
      const headers = splitRow(trimmed);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().includes("|")) {
        const cols = splitRow(lines[j]);
        while (cols.length < headers.length) cols.push("");
        rows.push(cols.slice(0, headers.length));
        j++;
      }
      blocks.push({
        id: nextBlockId(),
        kind: "table",
        text: "",
        headers,
        rows: rows.length > 0 ? rows : [headers.map(() => "")],
      });
      i = j;
      continue;
    }

    const taskMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s?(.*)$/);
    if (taskMatch) {
      const fmt = stripInlineFormatting(taskMatch[2]);
      blocks.push({
        id: nextBlockId(),
        kind: "task",
        checked: taskMatch[1].toLowerCase() === "x",
        ...fmt,
      });
      i++;
      continue;
    }

    if (trimmed.startsWith("## ")) {
      const fmt = stripInlineFormatting(trimmed.slice(3));
      blocks.push({ id: nextBlockId(), kind: "h2", ...fmt });
      i++;
      continue;
    }
    if (trimmed.startsWith("# ")) {
      const fmt = stripInlineFormatting(trimmed.slice(2));
      blocks.push({ id: nextBlockId(), kind: "h1", ...fmt });
      i++;
      continue;
    }
    if (trimmed.startsWith("> ")) {
      const fmt = stripInlineFormatting(trimmed.slice(2));
      blocks.push({ id: nextBlockId(), kind: "quote", ...fmt });
      i++;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const fmt = stripInlineFormatting(line.replace(/^\s*[-*]\s+/, ""));
      blocks.push({ id: nextBlockId(), kind: "bullet", ...fmt });
      i++;
      continue;
    }

    const fmt = stripInlineFormatting(line);
    blocks.push({ id: nextBlockId(), kind: "text", ...fmt });
    i++;
  }

  if (blocks.length === 0) {
    blocks.push({ id: nextBlockId(), kind: "text", text: "" });
  }
  return blocks;
}

function serializeBlocksToMarkdown(blocks: EditorBlock[]): string {
  return blocks
    .map((b) => {
      if (b.kind === "table" && b.headers) {
        const clean = (s: string) => s.replace(/\|/g, "/").replace(/\r?\n/g, " ");
        const headerLine = `| ${b.headers.map((h) => clean(h || "Coluna")).join(" | ")} |`;
        const sepLine = `| ${b.headers.map(() => "---").join(" | ")} |`;
        const rowLines = (b.rows || []).map(
          (r) => `| ${b.headers!.map((_, idx) => clean(r[idx] || "")).join(" | ")} |`
        );
        return [headerLine, sepLine, ...rowLines].join("\n");
      }
      let txt = b.spans && b.spans.some((s) => Boolean(s.color))
        ? b.spans
            .map((s) => (s.color ? `<span style="color:${s.color}">${s.text}</span>` : s.text))
            .join("")
        : b.text || "";
      if (txt) {
        if (b.italic) txt = `*${txt}*`;
        if (b.underline) txt = `<u>${txt}</u>`;
        if (b.strike) txt = `~~${txt}~~`;
        if (b.bold) txt = `**${txt}**`;
      }
      if (b.kind === "h1") return `# ${txt}`;
      if (b.kind === "h2") return `## ${txt}`;
      if (b.kind === "task") return `- [${b.checked ? "x" : " "}] ${txt}`;
      if (b.kind === "bullet") return `- ${txt}`;
      if (b.kind === "quote") return `> ${txt}`;
      return txt;
    })
    .join("\n");
}

function getTableAccentColors(accent: TableAccentId, dark: boolean) {
  switch (accent) {
    case "blue":
      return { bg: dark ? "rgba(59,130,246,0.18)" : "rgba(37,99,235,0.11)", fg: dark ? "#93C5FD" : "#1D4ED8" };
    case "emerald":
      return { bg: dark ? "rgba(16,185,129,0.18)" : "rgba(5,150,105,0.11)", fg: dark ? "#6EE7B7" : "#047857" };
    case "amber":
      return { bg: dark ? "rgba(245,158,11,0.18)" : "rgba(217,119,6,0.12)", fg: dark ? "#FCD34D" : "#B45309" };
    case "rose":
      return { bg: dark ? "rgba(244,63,94,0.18)" : "rgba(225,29,72,0.11)", fg: dark ? "#FDA4AF" : "#BE123C" };
    case "violet":
      return { bg: dark ? "rgba(139,92,246,0.18)" : "rgba(124,58,237,0.11)", fg: dark ? "#C4B5FD" : "#6D28D9" };
    default:
      return null;
  }
}

export function CraftEditor({
  note,
  unlocked,
  backLabel,
  editorTitle,
  editorBody,
  autoFocusTitle = false,
  editorFont,
  lineSpacing,
  defaultPaperColor = "",
  defaultPaperTexture = "none",
  defaultPaperWidth = "standard",
  defaultBackdropColor = "",
  defaultBackdropTexture = "none",
  tokens,
  reduceTransparency,
  reduceMotion,
  bottomInset,
  unlockInput,
  unlockError,
  onChangeUnlockInput,
  onSubmitUnlock,
  onChangeTitle,
  onChangeBody,
  onSaveNow,
  onBack,
  onOpenFolderPicker,
  onToggleFlag,
  onToggleLock,
  onDeletePermanent,
  onChangeNotePaper,
}: CraftEditorProps) {
  const [blocks, setBlocks] = useState<EditorBlock[]>(() => parseMarkdownToBlocks(editorBody));
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [focusedTarget, setFocusedTarget] = useState<"title" | "block" | "cell" | null>(null);
  const [activeCell, setActiveCell] = useState<{ blockId: string; r: number; c: number } | null>(null);
  const [selectionTick, setSelectionTick] = useState(0);
  const [activeSheet, setActiveSheet] = useState<null | "more">(null);
  const [showColorStrip, setShowColorStrip] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [scrolledHeader, setScrolledHeader] = useState(false);

  const keyboardOffsetAnim = useRef(new Animated.Value(0)).current;
  const titleInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const blockInputRefs = useRef<Record<string, React.ComponentRef<typeof TextInput> | null>>({});
  const blockSelectionsRef = useRef<Record<string, { start: number; end: number }>>({});
  const lastNoteIdRef = useRef<string>(note.id);
  const lastUnlockedRef = useRef<boolean>(unlocked);

  const screenWidth = Dimensions.get("window").width || 390;
  const panX = useRef(new Animated.Value(0)).current;

  // Re-parse blocks ONLY when switching to a different note or unlocking a vault note
  useEffect(() => {
    if (lastNoteIdRef.current !== note.id || lastUnlockedRef.current !== unlocked) {
      lastNoteIdRef.current = note.id;
      lastUnlockedRef.current = unlocked;
      panX.setValue(0);
      setShowColorStrip(false);
      setActiveCell(null);
      setFocusedTarget(null);
      blockSelectionsRef.current = {};
      const parsed = parseMarkdownToBlocks(editorBody);
      setBlocks(parsed);
      setFocusedBlockId(null);
    }
  }, [note.id, unlocked, editorBody, panX]);

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const s1 = Keyboard.addListener(showEvent, (e) => {
      const h = e?.endCoordinates?.height || 0;
      setKeyboardVisible(true);
      setKeyboardHeight(h);
      Animated.timing(keyboardOffsetAnim, {
        toValue: h,
        duration: reduceMotion ? 0 : (e?.duration || 220),
        useNativeDriver: false,
      }).start();
    });
    const s2 = Keyboard.addListener(hideEvent, (e) => {
      setKeyboardVisible(false);
      setKeyboardHeight(0);
      Animated.timing(keyboardOffsetAnim, {
        toValue: 0,
        duration: reduceMotion ? 0 : (e?.duration || 200),
        useNativeDriver: false,
      }).start();
    });
    return () => {
      s1.remove();
      s2.remove();
    };
  }, [keyboardOffsetAnim, reduceMotion]);

  const edgeSwipeResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (evt, g) =>
        evt.nativeEvent.pageX < 32 && g.dx > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onPanResponderMove: (_, g) => {
        if (g.dx > 0) panX.setValue(g.dx);
      },
      onPanResponderRelease: (_, g) => {
        const projected = g.dx + g.vx * 140;
        if (projected > screenWidth * 0.36 || g.vx > 0.9) {
          Animated.timing(panX, {
            toValue: screenWidth,
            duration: reduceMotion ? 60 : 170,
            useNativeDriver: true,
          }).start(() => {
            panX.setValue(0);
            onBack();
          });
        } else {
          Animated.spring(panX, {
            toValue: 0,
            damping: 28,
            stiffness: 320,
            mass: 0.85,
            useNativeDriver: true,
          }).start();
        }
      },
    })
  ).current;

  const commitBlocks = (nextBlocks: EditorBlock[]) => {
    const safe = nextBlocks.length > 0 ? nextBlocks : [{ id: nextBlockId(), kind: "text" as BlockKind, text: "" }];
    setBlocks(safe);
    onChangeBody(serializeBlocksToMarkdown(safe));
  };

  const activeBlock = useMemo(
    () => blocks.find((b) => b.id === focusedBlockId) || blocks[blocks.length - 1] || null,
    [blocks, focusedBlockId]
  );

  const updateBlockText = (blockId: string, nextText: string) => {
    // Handle Return key splitting into a clean new block with zero Markdown symbols
    if (nextText.includes("\n")) {
      const idx = blocks.findIndex((b) => b.id === blockId);
      if (idx === -1) return;
      const cur = blocks[idx];
      const parts = nextText.split("\n");
      const nlPos = nextText.indexOf("\n");
      const firstPart = parts[0];
      const restText = parts.slice(1).join(" ");

      // Pressing Enter on an empty task/bullet/quote exits back to normal text
      if (!firstPart.trim() && !restText.trim() && (cur.kind === "task" || cur.kind === "bullet" || cur.kind === "quote")) {
        const updated = blocks.map((b) => (b.id === blockId ? { ...b, kind: "text" as BlockKind, text: "", spans: undefined } : b));
        commitBlocks(updated);
        return;
      }

      const nextKind: BlockKind =
        cur.kind === "task" || cur.kind === "bullet" ? cur.kind : "text";
      const firstSpans = sliceSpans(cur.spans, cur.text, 0, Math.min(cur.text.length, nlPos));
      const restSpans = sliceSpans(cur.spans, cur.text, Math.min(cur.text.length, nlPos), cur.text.length);
      const newBlock: EditorBlock = {
        id: nextBlockId(),
        kind: nextKind,
        text: restText,
        spans: restSpans,
        checked: nextKind === "task" ? false : undefined,
      };
      const next = [
        ...blocks.slice(0, idx),
        { ...cur, text: firstPart, spans: firstSpans },
        newBlock,
        ...blocks.slice(idx + 1),
      ];
      commitBlocks(next);
      setFocusedBlockId(newBlock.id);
      setFocusedTarget("block");
      setActiveCell(null);
      setTimeout(() => blockInputRefs.current[newBlock.id]?.focus(), 20);
      return;
    }

    const next = blocks.map((b) =>
      b.id === blockId
        ? {
            ...b,
            text: nextText,
            spans: applyTextEditToSpans(b.text, b.spans, nextText),
          }
        : b
    );
    commitBlocks(next);
  };

  const handleBlockKeyPress = (blockId: string, key: string) => {
    if (key !== "Backspace") return;
    const idx = blocks.findIndex((b) => b.id === blockId);
    if (idx === -1) return;
    const cur = blocks[idx];
    if (cur.text.length > 0) return;

    if (cur.kind !== "text") {
      commitBlocks(blocks.map((b) => (b.id === blockId ? { ...b, kind: "text" } : b)));
      return;
    }
    if (idx === 0) {
      setFocusedTarget("title");
      setFocusedBlockId(null);
      titleInputRef.current?.focus();
      return;
    }
    if (blocks.length > 1 && idx > 0) {
      const prev = blocks[idx - 1];
      const next = blocks.filter((b) => b.id !== blockId);
      commitBlocks(next);
      setFocusedBlockId(prev.id);
      setTimeout(() => blockInputRefs.current[prev.id]?.focus(), 20);
    }
  };

  const toggleInlineStyle = (prop: "bold" | "italic" | "underline" | "strike") => {
    hapticLight();
    const targetId = activeBlock?.id;
    if (!targetId) return;
    commitBlocks(
      blocks.map((b) => (b.id === targetId ? { ...b, [prop]: !b[prop] } : b))
    );
  };

  const applySelectedTextColor = (hex: string) => {
    hapticLight();
    if (focusedTarget === "cell" && activeCell) {
      commitBlocks(
        blocks.map((b) => {
          if (b.id !== activeCell.blockId || b.kind !== "table") return b;
          const nextMap = { ...(b.cellTextColors || {}) };
          const key = `${activeCell.r}:${activeCell.c}`;
          if (!hex) delete nextMap[key];
          else nextMap[key] = hex;
          return { ...b, cellTextColors: nextMap };
        })
      );
      return;
    }

    if (focusedTarget === "block" && focusedBlockId) {
      const target = blocks.find((b) => b.id === focusedBlockId && b.kind !== "table");
      if (!target || !target.text) return;
      const sel = blockSelectionsRef.current[target.id];
      const hasRange = Boolean(sel && sel.end > sel.start);
      const start = hasRange ? sel.start : 0;
      const end = hasRange ? sel.end : target.text.length;
      const nextSpans = applyColorToSpanRange(target.text, target.spans, start, end, hex);
      commitBlocks(
        blocks.map((b) => (b.id === target.id ? { ...b, spans: nextSpans } : b))
      );
    }
  };

  const activeSelectedTextColor = useMemo(() => {
    void selectionTick;
    if (focusedTarget === "cell" && activeCell) {
      const tbl = blocks.find((b) => b.id === activeCell.blockId && b.kind === "table");
      return tbl?.cellTextColors?.[`${activeCell.r}:${activeCell.c}`] || "";
    }
    if (focusedTarget === "block" && focusedBlockId) {
      const target = blocks.find((b) => b.id === focusedBlockId && b.kind !== "table");
      if (!target || !target.text) return "";
      const sel = blockSelectionsRef.current[target.id];
      const hasRange = Boolean(sel && sel.end > sel.start);
      return getUniformRangeColor(
        target.text,
        target.spans,
        hasRange ? sel.start : 0,
        hasRange ? sel.end : target.text.length
      );
    }
    return "";
  }, [activeCell, blocks, focusedBlockId, focusedTarget, selectionTick]);

  const toggleBlockKind = (kind: Exclude<BlockKind, "text" | "table">) => {
    hapticLight();
    const targetId = activeBlock?.id;
    if (!targetId) return;
    commitBlocks(
      blocks.map((b) => {
        if (b.id !== targetId) return b;
        const nextKind: BlockKind = b.kind === kind ? "text" : kind;
        return {
          ...b,
          kind: nextKind,
          checked: nextKind === "task" ? Boolean(b.checked) : undefined,
        };
      })
    );
  };

  const insertTableBlock = () => {
    hapticLight();
    const idx = activeBlock ? blocks.findIndex((b) => b.id === activeBlock.id) : blocks.length - 1;
    const tableBlock: EditorBlock = {
      id: nextBlockId(),
      kind: "table",
      text: "",
      headers: ["Tema", "Item", "Status"],
      rows: [
        ["Geral", "Tarefa 1", "Pendente"],
        ["Geral", "Tarefa 2", "Em andamento"],
      ],
    };
    const trailingText: EditorBlock = { id: nextBlockId(), kind: "text", text: "" };
    const next = [
      ...blocks.slice(0, idx + 1),
      tableBlock,
      trailingText,
      ...blocks.slice(idx + 1),
    ];
    commitBlocks(next);
  };

  const handleShareNote = async () => {
    setActiveSheet(null);
    const title = editorTitle.trim() || note.title || "Nota";
    const plainBody = blocks
      .map((b) => (b.kind === "table" ? serializeBlocksToMarkdown([b]) : b.text))
      .join("\n")
      .trim();
    const message = plainBody ? `${title}\n\n${plainBody}` : title;
    try {
      await Share.share({ title, message });
    } catch {}
  };

  const stats = useMemo(() => countNoteStats(editorBody), [editorBody]);
  const fontFamily = resolveEditorFontFamily(editorFont);
  const bodyLineHeight = lineSpacing === "compact" ? 23 : 27;

  const effectivePaperColorId = note.paperColor ?? defaultPaperColor;
  const effectivePaperTex = note.paperTexture ?? defaultPaperTexture;
  const effectivePaperWidth = note.paperWidth ?? defaultPaperWidth;
  const effectiveBackdropColorId = note.backdropColor ?? defaultBackdropColor;
  const effectiveBackdropTex = note.backdropTexture ?? defaultBackdropTexture;

  const paperBg = resolvePaperColor(effectivePaperColorId, tokens.dark) || tokens.editorBg;
  const backdropBg = resolveBackdropColor(effectiveBackdropColorId, tokens.dark);
  const hasBackdrop = Boolean(backdropBg) || effectiveBackdropTex !== "none";
  const effectiveTextColor = tokens.textPrimary;

  const sideMargin =
    effectivePaperWidth === "compact"
      ? 24
      : effectivePaperWidth === "standard"
        ? hasBackdrop ? 12 : 0
        : effectivePaperWidth === "wide"
          ? hasBackdrop ? 6 : 0
          : 0;

  return (
    <Animated.View
      {...edgeSwipeResponder.panHandlers}
      style={[
        styles.editorRoot,
        {
          backgroundColor: hasBackdrop ? (backdropBg || tokens.stageBg) : paperBg,
          transform: [{ translateX: panX }],
        },
      ]}
    >
      {/* Slightly Taller Top Bar (52pt) — zIndex ensures text never overlaps top controls */}
      <TranslucentBar
        tokens={tokens}
        reduceTransparency={reduceTransparency}
        borderBottomOnly={scrolledHeader}
        style={[
          styles.topToolbarZ,
          !scrolledHeader
            ? { backgroundColor: "transparent", borderBottomWidth: 0 }
            : undefined,
        ]}
        contentStyle={styles.topToolbar}
      >
        <Pressable
          onPress={onBack}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`Voltar para ${backLabel}`}
          style={({ pressed }) => [
            styles.backButton,
            { opacity: pressed ? 0.55 : 1 },
          ]}
        >
          <Ionicons name="chevron-back" size={23} color={tokens.accent} />
          <Text style={[styles.backButtonLabel, { color: tokens.accent }]} numberOfLines={1}>
            {backLabel}
          </Text>
        </Pressable>

        <View style={styles.centerTitleSlot}>
          {scrolledHeader && (
            <Text style={[styles.compactNavTitle, { color: tokens.textPrimary }]} numberOfLines={1}>
              {editorTitle.trim() || note.title || "Sem título"}
            </Text>
          )}
        </View>

        <View style={styles.trailingActions}>
          <Pressable
            onPress={() => {
              hapticLight();
              Keyboard.dismiss();
              setActiveSheet("more");
            }}
            hitSlop={8}
            accessibilityLabel="Opções da nota"
            style={({ pressed }) => [styles.toolbarIconBtn, { opacity: pressed ? 0.55 : 1 }]}
          >
            <Ionicons name="ellipsis-horizontal-circle" size={23} color={tokens.accent} />
          </Pressable>

          {keyboardVisible && (
            <Pressable
              onPress={() => {
                hapticLight();
                onSaveNow?.();
                Keyboard.dismiss();
              }}
              hitSlop={8}
              style={({ pressed }) => [
                styles.savePillBtn,
                { backgroundColor: tokens.primaryBtnBg, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Text style={[styles.savePillText, { color: tokens.primaryBtnText }]}>OK</Text>
            </Pressable>
          )}
        </View>
      </TranslucentBar>

      {note.locked && !unlocked ? (
        <KeyboardAvoidingView
          style={styles.lockedCenter}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={[styles.lockedCard, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
            <View style={[styles.lockBadgeCircle, { backgroundColor: tokens.accentSoft }]}>
              <Ionicons name="lock-closed" size={22} color={tokens.accent} />
            </View>
            <Text style={[styles.lockedTitle, { color: tokens.textPrimary }]}>Nota protegida</Text>
            <Text style={[styles.lockedDesc, { color: tokens.textSecondary }]}>
              Digite a senha do cofre para ler e editar.
            </Text>
            <TextInput
              value={unlockInput}
              onChangeText={onChangeUnlockInput}
              placeholder="Senha do cofre"
              placeholderTextColor={tokens.textTertiary}
              secureTextEntry
              returnKeyType="done"
              onSubmitEditing={onSubmitUnlock}
              style={[
                styles.vaultInput,
                { backgroundColor: tokens.elevated, color: tokens.textPrimary, borderColor: tokens.border },
              ]}
            />
            {unlockError ? (
              <Text style={[styles.errorText, { color: tokens.danger }]}>{unlockError}</Text>
            ) : null}
            <Pressable
              onPress={onSubmitUnlock}
              style={({ pressed }) => [
                styles.unlockBtn,
                { backgroundColor: tokens.primaryBtnBg, transform: [{ scale: pressed ? 0.98 : 1 }] },
              ]}
            >
              <Text style={[styles.unlockBtnText, { color: tokens.primaryBtnText }]}>
                Desbloquear
              </Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      ) : (
        <View style={styles.flexOne}>
          <ScrollView
            style={[
              styles.flexOne,
              !note.trashed && {
                marginBottom:
                  keyboardHeight +
                  (showColorStrip ? 166 : 74) +
                  (keyboardVisible ? 4 : Math.max(8, bottomInset)),
              },
            ]}
            contentContainerStyle={[
              styles.documentOuterScroll,
              {
                paddingHorizontal: sideMargin,
                paddingTop: hasBackdrop ? 8 : 0,
                paddingBottom: 32,
              },
            ]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            onScroll={(e) => {
              const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
              const canOverflow = contentSize.height > layoutMeasurement.height + 64;
              if (!canOverflow) {
                if (scrolledHeader) setScrolledHeader(false);
                return;
              }
              const y = contentOffset.y;
              if (y > 60 && !scrolledHeader) setScrolledHeader(true);
              else if (y < 24 && scrolledHeader) setScrolledHeader(false);
            }}
            scrollEventThrottle={32}
          >
            <View
              style={[
                styles.paperSheet,
                {
                  backgroundColor: paperBg,
                  borderRadius: hasBackdrop ? 18 : 0,
                  borderWidth: hasBackdrop ? StyleSheet.hairlineWidth : 0,
                  borderColor: tokens.border,
                  paddingHorizontal: effectivePaperWidth === "compact" ? 16 : 24,
                },
              ]}
            >
              <PaperSurfaceTexture texture={effectivePaperTex} dark={tokens.dark} />

              {/* Apple Notes-style Centered Timestamp (single line on calendar notes — no duplicate date) */}
              <View style={styles.appleTimestampRow}>
                {note.calendar_date ? (
                  <View style={styles.metaInlineBtn}>
                    <Ionicons name="calendar-outline" size={12} color={tokens.textTertiary} />
                    <Text style={[styles.appleTimestampText, { color: tokens.textTertiary }]} numberOfLines={1}>
                      {(() => {
                        const d = new Date(note.updated_at);
                        const time = Number.isNaN(d.getTime())
                          ? ""
                          : " · " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
                        return formatCalendarDateLong(note.calendar_date) + time;
                      })()}
                    </Text>
                  </View>
                ) : (
                  <>
                    <Text style={[styles.appleTimestampText, { color: tokens.textTertiary }]}>
                      {(() => {
                        const d = new Date(note.updated_at);
                        if (Number.isNaN(d.getTime())) return "";
                        return (
                          d.toLocaleDateString("pt-BR", {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                          }) +
                          " às " +
                          d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
                        );
                      })()}
                    </Text>
                    {note.folder ? (
                      <Pressable
                        onPress={onOpenFolderPicker}
                        disabled={note.trashed}
                        hitSlop={8}
                        style={styles.metaInlineBtn}
                      >
                        <Ionicons name="folder-outline" size={12} color={tokens.textTertiary} />
                        <Text style={[styles.metaInlineText, { color: tokens.textTertiary }]} numberOfLines={1}>
                          {note.folder.replace(/\//g, " › ")}
                        </Text>
                      </Pressable>
                    ) : null}
                  </>
                )}
              </View>

              {/* Title Input — receives immediate autoFocus on new note (zero flicker) */}
              <TextInput
                ref={titleInputRef}
                value={editorTitle}
                onChangeText={onChangeTitle}
                placeholder="Título"
                placeholderTextColor={tokens.textTertiary}
                editable={!note.trashed}
                autoFocus={autoFocusTitle && unlocked && !note.trashed}
                returnKeyType="next"
                blurOnSubmit={false}
                onFocus={() => {
                  setFocusedTarget("title");
                  setActiveCell(null);
                }}
                onSubmitEditing={() => {
                  const first = blocks.find((b) => b.kind !== "table");
                  if (first) {
                    setFocusedBlockId(first.id);
                    setFocusedTarget("block");
                    setActiveCell(null);
                    blockInputRefs.current[first.id]?.focus();
                  }
                }}
                style={[
                  styles.titleInput,
                  { color: effectiveTextColor, fontFamily },
                ]}
              />

              {/* Clean Normal Visual Blocks (ZERO Markdown symbols shown!) */}
              <View style={styles.blocksFlow}>
                {blocks.map((block, bIdx) => {
                  if (block.kind === "table" && block.headers) {
                    const tableData: TableBlockData = {
                      headers: block.headers,
                      rows: block.rows || [block.headers.map(() => "")],
                      colWidths: block.colWidths,
                      style: block.tableStyle || "grid",
                      accent: block.tableAccent ?? "blue",
                      cellColors: block.cellColors,
                      cellTextColors: block.cellTextColors,
                    };
                    return (
                      <DynamicTableBlock
                        key={block.id}
                        data={tableData}
                        tokens={tokens}
                        reduceMotion={reduceMotion}
                        bottomInset={bottomInset}
                        editable={!note.trashed}
                        onFocusCell={(r, c) => {
                          setFocusedTarget("cell");
                          setActiveCell({ blockId: block.id, r, c });
                        }}
                        onChange={(nextData) => {
                          commitBlocks(
                            blocks.map((b) =>
                              b.id === block.id
                                ? {
                                    ...b,
                                    headers: nextData.headers,
                                    rows: nextData.rows,
                                    colWidths: nextData.colWidths,
                                    tableStyle: nextData.style,
                                    tableAccent: nextData.accent,
                                    cellColors: nextData.cellColors,
                                    cellTextColors: nextData.cellTextColors,
                                  }
                                : b
                            )
                          );
                        }}
                        onDelete={() => {
                          commitBlocks(blocks.filter((b) => b.id !== block.id));
                        }}
                      />
                    );
                  }

                  const textDeco =
                    block.underline && block.strike
                      ? "underline line-through"
                      : block.underline
                        ? "underline"
                        : block.strike || (block.kind === "task" && block.checked)
                          ? "line-through"
                          : "none";

                  const blockStyle = [
                    styles.blockInput,
                    {
                      color:
                        block.kind === "task" && block.checked
                          ? tokens.textTertiary
                          : block.kind === "quote"
                            ? tokens.textSecondary
                            : effectiveTextColor,
                      fontFamily,
                      fontSize:
                        block.kind === "h1" ? 22 : block.kind === "h2" ? 18.5 : 16,
                      lineHeight:
                        block.kind === "h1" ? 28 : block.kind === "h2" ? 25 : bodyLineHeight,
                      fontWeight:
                        block.bold || block.kind === "h1" || block.kind === "h2"
                          ? ("700" as const)
                          : ("400" as const),
                      fontStyle: block.italic ? ("italic" as const) : ("normal" as const),
                      textDecorationLine: textDeco as any,
                    },
                  ];

                  return (
                    <View
                      key={block.id}
                      style={[
                        styles.blockRow,
                        block.kind === "quote" && {
                          borderLeftWidth: 3,
                          borderLeftColor: tokens.accent,
                          paddingLeft: 16,
                          marginVertical: 4,
                        },
                      ]}
                    >
                      {block.kind === "task" && (
                        <Pressable
                          onPress={() => {
                            if (note.trashed) return;
                            hapticLight();
                            commitBlocks(
                              blocks.map((b) =>
                                b.id === block.id ? { ...b, checked: !b.checked } : b
                              )
                            );
                          }}
                          hitSlop={8}
                          style={styles.taskCheckTap}
                        >
                          <Ionicons
                            name={block.checked ? "checkbox" : "square-outline"}
                            size={20}
                            color={block.checked ? tokens.ok : tokens.textSecondary}
                          />
                        </Pressable>
                      )}
                      {block.kind === "bullet" && (
                        <View style={[styles.bulletDot, { backgroundColor: tokens.textSecondary }]} />
                      )}
                      <TextInput
                        ref={(el) => {
                          blockInputRefs.current[block.id] = el;
                        }}
                        value={block.spans && block.spans.some((s) => Boolean(s.color)) ? undefined : block.text}
                        onFocus={() => {
                          setFocusedBlockId(block.id);
                          setFocusedTarget("block");
                          setActiveCell(null);
                        }}
                        onSelectionChange={(e) => {
                          blockSelectionsRef.current[block.id] = e.nativeEvent.selection;
                          setSelectionTick((t) => t + 1);
                        }}
                        onChangeText={(val) => updateBlockText(block.id, val)}
                        onKeyPress={(e) => handleBlockKeyPress(block.id, e.nativeEvent.key)}
                        placeholder={
                          bIdx === 0 && blocks.length === 1
                            ? "Escreva aqui…"
                            : block.kind === "h1"
                              ? "Título"
                              : block.kind === "task"
                                ? "Tarefa"
                                : ""
                        }
                        placeholderTextColor={tokens.textTertiary}
                        editable={!note.trashed}
                        multiline
                        scrollEnabled={false}
                        textAlignVertical="top"
                        style={blockStyle}
                      >
                        {block.spans && block.spans.some((s) => Boolean(s.color))
                          ? block.spans.map((seg, sIdx) => (
                              <Text
                                key={sIdx}
                                style={seg.color ? { color: seg.color } : undefined}
                              >
                                {seg.text}
                              </Text>
                            ))
                          : null}
                      </TextInput>
                    </View>
                  );
                })}

                {/* Tappable empty paper area below blocks to keep writing effortlessly */}
                <Pressable
                  style={styles.paperTailTap}
                  onPress={() => {
                    const last = blocks[blocks.length - 1];
                    if (last && last.kind !== "table") {
                      setFocusedBlockId(last.id);
                      setFocusedTarget("block");
                      setActiveCell(null);
                      blockInputRefs.current[last.id]?.focus();
                    } else {
                      const nb: EditorBlock = { id: nextBlockId(), kind: "text", text: "" };
                      commitBlocks([...blocks, nb]);
                      setFocusedBlockId(nb.id);
                      setFocusedTarget("block");
                      setActiveCell(null);
                      setTimeout(() => blockInputRefs.current[nb.id]?.focus(), 20);
                    }
                  }}
                />
              </View>
            </View>
          </ScrollView>

          {/* Floating Movable Liquid Glass Formatting Bar (rides cleanly above keyboard) */}
          {!note.trashed && (
            <Animated.View
              pointerEvents="box-none"
              style={[
                styles.floatingFormatHost,
                {
                  bottom: Animated.add(
                    keyboardOffsetAnim,
                    keyboardVisible ? 10 : Math.max(14, bottomInset + 6)
                  ),
                },
              ]}
            >
              {showColorStrip && (
                <LiquidGlassCapsule
                  tokens={tokens}
                  reduceTransparency={reduceTransparency}
                  radius={20}
                  style={styles.floatingColorCapsule}
                  contentStyle={styles.colorStripInner}
                >
                  <View style={styles.colorSquaresGrid}>
                    {LETTER_COLORS.map((c) => {
                      const active = activeSelectedTextColor === c.hex;
                      const isLightSwatch = c.hex.toUpperCase() === "#F4F4F5";
                      return (
                        <Pressable
                          key={c.label}
                          hitSlop={4}
                          accessibilityLabel={`Cor da letra: ${c.label}`}
                          accessibilityState={{ selected: active }}
                          onPress={() => applySelectedTextColor(c.hex)}
                          style={({ pressed }) => [
                            styles.letterColorSquare,
                            {
                              backgroundColor: c.hex || tokens.surface,
                              borderColor: active ? tokens.accent : tokens.border,
                              borderWidth: active ? 2 : StyleSheet.hairlineWidth,
                              transform: [{ scale: pressed ? 0.92 : 1 }],
                            },
                          ]}
                        >
                          {!c.hex ? (
                            <Text
                              style={[
                                styles.letterColorDefaultGlyph,
                                { color: active ? tokens.accent : tokens.textPrimary },
                              ]}
                            >
                              A
                            </Text>
                          ) : active ? (
                            <Ionicons
                              name="checkmark"
                              size={15}
                              color={isLightSwatch ? "#18181B" : "#FFFFFF"}
                            />
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                </LiquidGlassCapsule>
              )}

              <LiquidGlassCapsule
                tokens={tokens}
                reduceTransparency={reduceTransparency}
                radius={27}
                style={styles.floatingFormatCapsule}
                contentStyle={styles.floatingFormatInner}
              >
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="always"
                  contentContainerStyle={styles.keyboardToolsScroll}
                >
                  <Pressable
                    onPress={() => toggleInlineStyle("bold")}
                    style={[styles.kbToolBtn, activeBlock?.bold && { backgroundColor: tokens.accentSoft }]}
                    accessibilityLabel="Negrito"
                  >
                    <Text style={[styles.kbToolLabel, { color: activeBlock?.bold ? tokens.accent : tokens.textPrimary, fontWeight: "700" }]}>B</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => toggleInlineStyle("italic")}
                    style={[styles.kbToolBtn, activeBlock?.italic && { backgroundColor: tokens.accentSoft }]}
                    accessibilityLabel="Itálico"
                  >
                    <Text style={[styles.kbToolLabel, { color: activeBlock?.italic ? tokens.accent : tokens.textPrimary, fontStyle: "italic" }]}>I</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => toggleInlineStyle("underline")}
                    style={[styles.kbToolBtn, activeBlock?.underline && { backgroundColor: tokens.accentSoft }]}
                    accessibilityLabel="Sublinhado"
                  >
                    <Text style={[styles.kbToolLabel, { color: activeBlock?.underline ? tokens.accent : tokens.textPrimary, textDecorationLine: "underline" }]}>U</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      setShowColorStrip((v) => !v);
                    }}
                    style={[styles.kbToolBtn, showColorStrip && { backgroundColor: tokens.accentSoft }]}
                    accessibilityLabel="Cor das letras"
                  >
                    <Text style={[styles.kbToolLabel, { color: activeSelectedTextColor || tokens.accent, fontWeight: "700" }]}>
                      A
                    </Text>
                    <View
                      style={{
                        width: 16,
                        height: 2.5,
                        borderRadius: 2,
                        backgroundColor: activeSelectedTextColor || tokens.accent,
                        marginTop: 4,
                      }}
                    />
                  </Pressable>

                  <View style={[styles.kbDivider, { backgroundColor: tokens.separator }]} />

                  <Pressable
                    onPress={() => toggleBlockKind("h1")}
                    style={[styles.kbToolBtn, activeBlock?.kind === "h1" && { backgroundColor: tokens.accentSoft }]}
                    accessibilityLabel="Título"
                  >
                    <Text style={[styles.kbToolLabel, { color: activeBlock?.kind === "h1" ? tokens.accent : tokens.textPrimary }]}>H1</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => toggleBlockKind("task")}
                    style={[styles.kbToolBtn, activeBlock?.kind === "task" && { backgroundColor: tokens.accentSoft }]}
                    accessibilityLabel="Lista de tarefas"
                  >
                    <Ionicons name="checkbox-outline" size={21} color={activeBlock?.kind === "task" ? tokens.accent : tokens.textPrimary} />
                  </Pressable>
                  <Pressable
                    onPress={() => toggleBlockKind("bullet")}
                    style={[styles.kbToolBtn, activeBlock?.kind === "bullet" && { backgroundColor: tokens.accentSoft }]}
                    accessibilityLabel="Lista"
                  >
                    <Ionicons name="list" size={22} color={activeBlock?.kind === "bullet" ? tokens.accent : tokens.textPrimary} />
                  </Pressable>
                  <Pressable
                    onPress={insertTableBlock}
                    style={({ pressed }) => [styles.kbToolBtn, pressed && { opacity: 0.55 }]}
                    accessibilityLabel="Inserir tabela"
                  >
                    <Ionicons name="grid-outline" size={20} color={tokens.accent} />
                  </Pressable>
                  <Pressable
                    onPress={() => toggleInlineStyle("strike")}
                    style={[styles.kbToolBtn, activeBlock?.strike && { backgroundColor: tokens.accentSoft }]}
                    accessibilityLabel="Tachado"
                  >
                    <Text style={[styles.kbToolLabel, { color: activeBlock?.strike ? tokens.accent : tokens.textSecondary, textDecorationLine: "line-through" }]}>S</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => toggleBlockKind("quote")}
                    style={[styles.kbToolBtn, activeBlock?.kind === "quote" && { backgroundColor: tokens.accentSoft }]}
                    accessibilityLabel="Citação"
                  >
                    <Ionicons name="reorder-two-outline" size={21} color={activeBlock?.kind === "quote" ? tokens.accent : tokens.textSecondary} />
                  </Pressable>
                </ScrollView>

                {keyboardVisible && (
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      Keyboard.dismiss();
                    }}
                    hitSlop={8}
                    accessibilityLabel="Ocultar teclado"
                    style={({ pressed }) => [
                      styles.kbDismissBtn,
                      { borderLeftColor: tokens.separator, opacity: pressed ? 0.55 : 1 },
                    ]}
                  >
                    <Ionicons name="chevron-down" size={20} color={tokens.textSecondary} />
                  </Pressable>
                )}
              </LiquidGlassCapsule>
            </Animated.View>
          )}
        </View>
      )}

      {/* More Document Actions Sheet (Fade Overlay) */}
      <BottomSheetModal
        visible={activeSheet === "more"}
        onClose={() => setActiveSheet(null)}
        title="Opções da nota"
        tokens={tokens}
        reduceMotion={reduceMotion}
        bottomInset={bottomInset}
      >
        <View style={styles.sheetBody}>
          <View style={[styles.statsStrip, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
            <View style={styles.statCell}>
              <Text style={[styles.statVal, { color: tokens.textPrimary }]}>{stats.words}</Text>
              <Text style={[styles.statLbl, { color: tokens.textTertiary }]}>Palavras</Text>
            </View>
            <View style={[styles.statSep, { backgroundColor: tokens.separator }]} />
            <View style={styles.statCell}>
              <Text style={[styles.statVal, { color: tokens.textPrimary }]}>{stats.tasksTotal}</Text>
              <Text style={[styles.statLbl, { color: tokens.textTertiary }]}>Tarefas</Text>
            </View>
            <View style={[styles.statSep, { backgroundColor: tokens.separator }]} />
            <View style={styles.statCell}>
              <Text style={[styles.statVal, { color: tokens.textPrimary }]}>{formatShortStamp(note.updated_at)}</Text>
              <Text style={[styles.statLbl, { color: tokens.textTertiary }]}>Editada</Text>
            </View>
          </View>

          <View style={[styles.menuGroup, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
            {!note.trashed ? (
              <>
                <MenuActionRow
                  icon={note.pinned ? "pin" : "pin-outline"}
                  label={note.pinned ? "Desafixar do topo" : "Fixar no topo"}
                  tokens={tokens}
                  onPress={() => {
                    setActiveSheet(null);
                    onToggleFlag("pinned");
                  }}
                />
                <MenuActionRow
                  icon={note.favorite ? "star" : "star-outline"}
                  label={note.favorite ? "Remover das favoritas" : "Favoritar"}
                  tokens={tokens}
                  onPress={() => {
                    setActiveSheet(null);
                    onToggleFlag("favorite");
                  }}
                />
                <MenuActionRow
                  icon="folder-outline"
                  label="Mover para pasta"
                  value={note.folder ? note.folder.replace(/\//g, " › ") : "Notas"}
                  tokens={tokens}
                  onPress={() => {
                    setActiveSheet(null);
                    setTimeout(onOpenFolderPicker, 120);
                  }}
                />
                <MenuActionRow
                  icon={note.locked ? "lock-open-outline" : "lock-closed-outline"}
                  label={note.locked ? "Remover proteção" : "Proteger no cofre"}
                  tokens={tokens}
                  onPress={() => {
                    setActiveSheet(null);
                    onToggleLock();
                  }}
                />
                <MenuActionRow
                  icon="share-outline"
                  label="Compartilhar"
                  tokens={tokens}
                  last
                  onPress={handleShareNote}
                />
              </>
            ) : (
              <MenuActionRow
                icon="arrow-undo-outline"
                label="Restaurar nota"
                tokens={tokens}
                last
                onPress={() => {
                  setActiveSheet(null);
                  onToggleFlag("trashed");
                }}
              />
            )}
          </View>

          <View style={[styles.menuGroup, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
            <MenuActionRow
              icon="trash-outline"
              label={note.trashed ? "Apagar permanentemente" : "Mover para a lixeira"}
              destructive
              last
              tokens={tokens}
              onPress={() => {
                setActiveSheet(null);
                if (note.trashed) onDeletePermanent();
                else onToggleFlag("trashed");
              }}
            />
          </View>
        </View>
      </BottomSheetModal>
    </Animated.View>
  );
}

function MenuActionRow({
  icon,
  label,
  value,
  destructive = false,
  last = false,
  tokens,
  onPress,
}: {
  icon: any;
  label: string;
  value?: string;
  destructive?: boolean;
  last?: boolean;
  tokens: ThemeTokens;
  onPress: () => void;
}) {
  return (
    <View>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [
          styles.menuRow,
          { backgroundColor: pressed ? tokens.surfacePressed : "transparent" },
        ]}
      >
        <Ionicons name={icon} size={19} color={destructive ? tokens.danger : tokens.textPrimary} />
        <Text
          style={[styles.menuRowLabel, { color: destructive ? tokens.danger : tokens.textPrimary }]}
          numberOfLines={1}
        >
          {label}
        </Text>
        {value ? (
          <Text style={[styles.menuRowValue, { color: tokens.textTertiary }]} numberOfLines={1}>
            {value}
          </Text>
        ) : null}
      </Pressable>
      {!last && <View style={[styles.menuHairline, { backgroundColor: tokens.separator }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  editorRoot: { flex: 1 },
  topToolbarZ: {
    zIndex: 40,
    elevation: 10,
  },
  topToolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 52,
    paddingHorizontal: 16,
  },
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
    paddingRight: 8,
    maxWidth: 136,
  },
  backButtonLabel: {
    fontSize: 16.5,
    fontWeight: "500",
    marginLeft: -4,
  },
  centerTitleSlot: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 8,
  },
  compactNavTitle: {
    fontSize: 15.5,
    fontWeight: "600",
  },
  trailingActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  toolbarIconBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  savePillBtn: {
    marginLeft: 4,
    paddingHorizontal: 16,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  savePillText: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  documentOuterScroll: {
    flexGrow: 1,
  },
  paperSheet: {
    flex: 1,
    minHeight: 540,
    paddingTop: 16,
    paddingBottom: 32,
    overflow: "hidden",
    borderCurve: "continuous",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  metaInlineBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaInlineText: {
    fontSize: 12.5,
    fontWeight: "500",
  },
  appleTimestampRow: {
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingTop: 4,
    paddingBottom: 8,
  },
  appleTimestampText: {
    fontSize: 12,
    fontWeight: "500",
    letterSpacing: -0.1,
  },
  titleInput: {
    fontSize: 26,
    fontWeight: "600",
    letterSpacing: -0.4,
    paddingVertical: 4,
    marginBottom: 8,
  },
  blocksFlow: {
    gap: 4,
  },
  blockRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  taskCheckTap: {
    paddingTop: 4,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 8,
    marginLeft: 4,
  },
  blockInput: {
    flex: 1,
    paddingVertical: 4,
    paddingHorizontal: 0,
  },
  paperTailTap: {
    minHeight: 180,
  },
  floatingFormatHost: {
    position: "absolute",
    left: 14,
    right: 14,
    gap: 8,
    zIndex: 60,
    elevation: 16,
  },
  floatingColorCapsule: {},
  floatingFormatCapsule: {
    height: 54,
  },
  floatingFormatInner: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
  },
  colorStripInner: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  colorSquaresGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
  },
  letterColorSquare: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  letterColorDefaultGlyph: {
    fontSize: 14,
    fontWeight: "700",
  },
  keyboardToolsScroll: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingRight: 8,
  },
  kbToolBtn: {
    minWidth: 42,
    height: 42,
    paddingHorizontal: 8,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  kbToolLabel: {
    fontSize: 16,
    fontWeight: "600",
  },
  kbDivider: {
    width: StyleSheet.hairlineWidth,
    height: 22,
    marginHorizontal: 4,
  },
  kbDismissBtn: {
    width: 42,
    height: 36,
    borderLeftWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 4,
  },
  lockedCenter: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  lockedCard: {
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    padding: 24,
    alignItems: "center",
    gap: 8,
  },
  lockBadgeCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  lockedTitle: {
    fontSize: 18,
    fontWeight: "600",
  },
  lockedDesc: {
    fontSize: 14,
    textAlign: "center",
  },
  vaultInput: {
    width: "100%",
    height: 44,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    fontSize: 15,
    marginTop: 4,
  },
  errorText: {
    fontSize: 13,
    fontWeight: "500",
  },
  unlockBtn: {
    width: "100%",
    height: 44,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  unlockBtnText: {
    fontSize: 15,
    fontWeight: "600",
  },
  sheetBody: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 16,
  },
  statsStrip: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
  },
  statCell: {
    flex: 1,
    alignItems: "center",
    gap: 4,
  },
  statVal: {
    fontSize: 15,
    fontWeight: "600",
    fontFamily: MONO_FONT,
    fontVariant: ["tabular-nums"],
  },
  statLbl: {
    fontSize: 11.5,
  },
  statSep: {
    width: StyleSheet.hairlineWidth,
    height: 24,
  },
  menuGroup: {
    borderRadius: 12,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 16,
    minHeight: 46,
  },
  menuRowLabel: {
    flex: 1,
    fontSize: 15.5,
  },
  menuRowValue: {
    fontSize: 13.5,
    maxWidth: 120,
  },
  menuHairline: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 48,
  },
});
