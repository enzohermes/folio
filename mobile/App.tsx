import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Keyboard,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import {
  BottomSheetModal,
  LiquidAmbientBackdrop,
  LiquidGlassCapsule,
  LiquidGlassSwitch,
  PALETTES,
  SegmentedControl,
  useSystemAccessibility,
} from "./src/components/LiquidGlass";
import {
  CraftPinnedCard,
  groupNotesByDate,
  SwipeableNoteRow,
} from "./src/components/NoteCollectionViews";
import { CraftEditor, NotePaperPatch } from "./src/components/CraftEditor";
import {
  addCustomFolder,
  CALENDAR_FOLDER,
  decodeNoteContent,
  deriveTitle,
  encodeNoteContent,
  formatCalendarDateLong,
  formatCalendarDateParts,
  generateNoteId,
  getTodayDateKey,
  isLoggedIn,
  loadFolders,
  loadMobileConfig,
  loadStoredNotes,
  MobileConfig,
  recordLocalTombstone,
  removeCustomFolder,
  renameCustomFolder,
  runDeltaSync,
  saveMobileConfig,
  saveStoredNotes,
  sortNotes,
  StoredNoteRecord,
  supabaseAuth,
  supabaseLogout,
} from "./src/storageAndSync";
import { createVerifier, decryptText, encryptText, verifyPassword } from "./src/crypto";
import {
  EditorFontId,
  LineSpacingId,
  MONO_FONT,
  PaletteId,
} from "./src/theme";

type RootTab = "notes" | "calendar" | "folders" | "profile";
type QuickFilter = "all" | "favorites" | "tasks" | "locked" | "trash";
type ActiveModal = null | "folder" | "renameFolder";

const PT_MONTHS = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

function tapHaptic(style = Haptics.ImpactFeedbackStyle.Light) {
  Haptics.impactAsync(style).catch(() => {});
}

function FolioMobileApp() {
  const insets = useSafeAreaInsets();
  const sysScheme = useColorScheme();
  const { reduceTransparency, reduceMotion } = useSystemAccessibility();

  const [config, setConfig] = useState<MobileConfig | null>(null);
  const [notes, setNotes] = useState<StoredNoteRecord[]>([]);
  const [folders, setFolders] = useState<string[]>([]);

  // 4 Native iOS Peer Tabs (Notas | Calendário | Pastas | Perfil)
  const [activeTab, setActiveTab] = useState<RootTab>("notes");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
  const [currentFolder, setCurrentFolder] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [pinnedCollapsed, setPinnedCollapsed] = useState(false);

  // Calendar Tab State
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());
  const [selectedCalDate, setSelectedCalDate] = useState(() => getTodayDateKey());

  // Active Note Editor State
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [editorTitle, setEditorTitle] = useState("");
  const [editorBody, setEditorBody] = useState("");
  const [autoFocusEditorTitle, setAutoFocusEditorTitle] = useState(false);
  const [vaultSessionKey, setVaultSessionKey] = useState<string | null>(null);
  const [unlockInput, setUnlockInput] = useState("");
  const [unlockError, setUnlockError] = useState<string | null>(null);

  // Single Active Sheet
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [assignFolderForNote, setAssignFolderForNote] = useState(false);
  const [newFolderInput, setNewFolderInput] = useState("");
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);

  // Sync & Account (inside Perfil tab)
  const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "ok" | "error">("idle");
  const [refreshing, setRefreshing] = useState(false);
  const [authUrl, setAuthUrl] = useState("");
  const [authKey, setAuthKey] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Vault Settings (inside Perfil tab)
  const [vaultNewPwd, setVaultNewPwd] = useState("");
  const [vaultOldPwd, setVaultOldPwd] = useState("");
  const [vaultSetupMsg, setVaultSetupMsg] = useState<string | null>(null);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resolvedDark = useMemo(() => {
    if (!config || config.theme === "system") return sysScheme === "dark";
    return config.theme === "dark";
  }, [config, sysScheme]);

  const tokens = useMemo(() => {
    const pid = config?.paletteId || "neutral";
    const pal = PALETTES[pid] || PALETTES.neutral;
    return resolvedDark ? pal.dark : pal.light;
  }, [config?.paletteId, resolvedDark]);

  const updateConfig = useCallback(async (patch: Partial<MobileConfig>) => {
    setConfig((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      saveMobileConfig(next).catch(() => {});
      return next;
    });
  }, []);

  useEffect(() => {
    (async () => {
      const [cfg, loadedNotes] = await Promise.all([
        loadMobileConfig(),
        loadStoredNotes(),
      ]);
      const loadedFolders = await loadFolders(loadedNotes);
      setConfig(cfg);
      if (cfg.sync_email) setAuthEmail(cfg.sync_email);
      setAuthUrl(cfg.sync_url);
      setAuthKey(cfg.sync_anon_key);
      setNotes(loadedNotes);
      setFolders(loadedFolders);

      if (isLoggedIn(cfg) && cfg.sync_auto) {
        setSyncStatus("syncing");
        try {
          const res = await runDeltaSync();
          setConfig(res.config);
          setNotes(res.notes);
          setFolders(await loadFolders(res.notes));
          setSyncStatus("ok");
        } catch {
          setSyncStatus("error");
        }
      }
    })();
  }, []);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) || null,
    [notes, activeNoteId]
  );

  const activeDecoded = useMemo(() => {
    if (!activeNote) return { content: "", unlocked: true };
    return decodeNoteContent(activeNote, vaultSessionKey);
  }, [activeNote, vaultSessionKey]);

  const triggerAutoSync = useCallback(
    (cfgOverride?: MobileConfig | null) => {
      const cfg = cfgOverride ?? config;
      if (!cfg || !isLoggedIn(cfg) || !cfg.sync_auto) return;
      if (autoSyncTimerRef.current) clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = setTimeout(async () => {
        setSyncStatus("syncing");
        try {
          const res = await runDeltaSync();
          setConfig(res.config);
          setNotes(res.notes);
          setFolders(await loadFolders(res.notes));
          setSyncStatus("ok");
        } catch {
          setSyncStatus("error");
        }
      }, 2200);
    },
    [config]
  );

  const persistNoteDraft = useCallback(
    async (noteId: string, nextTitle: string, nextBody: string) => {
      setNotes((prev) => {
        const idx = prev.findIndex((n) => n.id === noteId);
        if (idx === -1) return prev;
        const target = prev[idx];
        if (target.locked && !vaultSessionKey) return prev;

        const cleanTitle = nextTitle.trim() || deriveTitle(nextBody);
        const encodedBody = encodeNoteContent(nextBody, target.locked, vaultSessionKey);
        if (!target.locked && target.title === cleanTitle && target.raw_body === encodedBody) {
          return prev;
        }

        const updated: StoredNoteRecord = {
          ...target,
          title: cleanTitle,
          raw_body: encodedBody,
          updated_at: new Date().toISOString(),
        };
        const nextList = sortNotes(prev.map((item) => (item.id === noteId ? updated : item)));
        saveStoredNotes(nextList).then(() => triggerAutoSync());
        return nextList;
      });
    },
    [vaultSessionKey, triggerAutoSync]
  );

  const openNote = useCallback(
    (note: StoredNoteRecord, focusTitle = false) => {
      tapHaptic();
      const dec = decodeNoteContent(note, vaultSessionKey);
      setUnlockError(null);
      setUnlockInput("");
      setEditorTitle(note.title === "Nota sem título" && !dec.content ? "" : note.title);
      setEditorBody(dec.content);
      setAutoFocusEditorTitle(focusTitle);
      setActiveNoteId(note.id);
    },
    [vaultSessionKey]
  );

  const handleTitleChange = (val: string) => {
    setEditorTitle(val);
    if (!activeNoteId) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      persistNoteDraft(activeNoteId, val, editorBody);
    }, 260);
  };

  const handleBodyChange = (val: string) => {
    setEditorBody(val);
    if (!activeNoteId) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      persistNoteDraft(activeNoteId, editorTitle, val);
    }, 260);
  };

  const closeEditor = async () => {
    tapHaptic();
    Keyboard.dismiss();
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (activeNoteId && activeDecoded.unlocked) {
      const target = notes.find((n) => n.id === activeNoteId);
      if (
        target &&
        !target.locked &&
        !target.pinned &&
        !target.favorite &&
        !target.calendar_date &&
        !editorTitle.trim() &&
        !editorBody.trim() &&
        target.raw_body === ""
      ) {
        const cleaned = notes.filter((n) => n.id !== activeNoteId);
        setNotes(cleaned);
        await saveStoredNotes(cleaned);
        setActiveNoteId(null);
        return;
      }
      await persistNoteDraft(activeNoteId, editorTitle, editorBody);
    }
    setActiveNoteId(null);
    setAutoFocusEditorTitle(false);
  };

  /**
   * Context-Aware Fast Note Creation ("entrar, escrever e sair — título e nota"):
   * Batches all state updates synchronously before background persistence to prevent flicker,
   * and focuses the Title input first.
   */
  const createContextualNote = (overrideFolder?: string, overrideDate?: string) => {
    tapHaptic(Haptics.ImpactFeedbackStyle.Medium);
    const now = new Date().toISOString();
    const id = generateNoteId();

    const isCalendarContext = Boolean(overrideDate) || activeTab === "calendar";
    const calDate = overrideDate || (isCalendarContext ? selectedCalDate : null);
    const targetFolder =
      overrideFolder !== undefined
        ? overrideFolder
        : isCalendarContext
          ? CALENDAR_FOLDER
          : currentFolder || "";

    const prettyDate = calDate ? formatCalendarDateLong(calDate) : "";
    const initialTitle = prettyDate
      ? prettyDate.charAt(0).toUpperCase() + prettyDate.slice(1)
      : "";

    const created: StoredNoteRecord = {
      id,
      title: initialTitle || "Nota sem título",
      folder: targetFolder,
      calendar_date: calDate,
      created_at: now,
      updated_at: now,
      pinned: false,
      favorite: quickFilter === "favorites",
      locked: false,
      trashed: false,
      trashed_at: null,
      raw_body: "",
    };

    const nextList = sortNotes([created, ...notes]);
    // Synchronous batch to eliminate flicker on open
    setNotes(nextList);
    if (quickFilter === "trash") setQuickFilter("all");
    setEditorTitle(initialTitle);
    setEditorBody("");
    setAutoFocusEditorTitle(true);
    setActiveNoteId(id);

    // Persist asynchronously in background
    (async () => {
      if (targetFolder) await addCustomFolder(targetFolder);
      await saveStoredNotes(nextList);
      setFolders(await loadFolders(nextList));
      triggerAutoSync();
    })();
  };

  const performSingleNoteFlag = async (
    noteId: string,
    field: "pinned" | "favorite" | "trashed"
  ) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    tapHaptic();
    const now = new Date().toISOString();
    const nextVal = !target[field];
    const updated: StoredNoteRecord = {
      ...target,
      [field]: nextVal,
      pinned:
        field === "trashed" && nextVal
          ? false
          : field === "pinned"
            ? nextVal
            : target.pinned,
      trashed_at: field === "trashed" ? (nextVal ? now : null) : target.trashed_at,
      updated_at: now,
    };
    const nextList = sortNotes(notes.map((n) => (n.id === noteId ? updated : n)));
    setNotes(nextList);
    await saveStoredNotes(nextList);
    triggerAutoSync();
    if (field === "trashed" && nextVal && activeNoteId === noteId) {
      setActiveNoteId(null);
    }
  };

  const toggleSingleNoteFlag = (
    noteId: string,
    field: "pinned" | "favorite" | "trashed"
  ) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    if (field === "trashed" && !target.trashed) {
      Alert.alert(
        "Excluir nota?",
        `Deseja mover “${target.title || "esta nota"}” para a lixeira?`,
        [
          { text: "Cancelar", style: "cancel" },
          {
            text: "Excluir",
            style: "destructive",
            onPress: () => {
              performSingleNoteFlag(noteId, "trashed");
            },
          },
        ]
      );
      return;
    }
    performSingleNoteFlag(noteId, field);
  };

  const deleteNotePermanently = (noteId: string) => {
    Alert.alert(
      "Apagar permanentemente?",
      "Esta nota será removida deste dispositivo e da nuvem.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Apagar",
          style: "destructive",
          onPress: async () => {
            tapHaptic(Haptics.ImpactFeedbackStyle.Heavy);
            const nextList = notes.filter((n) => n.id !== noteId);
            setNotes(nextList);
            await saveStoredNotes(nextList);
            await recordLocalTombstone(noteId);
            if (activeNoteId === noteId) setActiveNoteId(null);
            triggerAutoSync();
          },
        },
      ]
    );
  };

  const handleChangeNotePaper = async (patch: NotePaperPatch) => {
    if (!activeNote) return;
    const updated: StoredNoteRecord = {
      ...activeNote,
      ...patch,
      updated_at: new Date().toISOString(),
    };
    const nextList = sortNotes(notes.map((n) => (n.id === activeNote.id ? updated : n)));
    setNotes(nextList);
    await saveStoredNotes(nextList);
    triggerAutoSync();
  };

  const toggleSelectNote = useCallback((noteId: string) => {
    tapHaptic();
    setSelectedIds((prev) =>
      prev.includes(noteId) ? prev.filter((id) => id !== noteId) : [...prev, noteId]
    );
  }, []);

  const performBatchToggleFlag = async (field: "pinned" | "favorite" | "trashed") => {
    if (selectedIds.length === 0) return;
    tapHaptic(Haptics.ImpactFeedbackStyle.Medium);
    const idSet = new Set(selectedIds);
    const targeted = notes.filter((n) => idSet.has(n.id));
    if (!targeted.length) return;
    const now = new Date().toISOString();
    const targetVal =
      field === "trashed"
        ? quickFilter !== "trash"
        : !targeted.every((n) => Boolean(n[field]));

    const nextList = sortNotes(
      notes.map((n) => {
        if (!idSet.has(n.id)) return n;
        return {
          ...n,
          [field]: targetVal,
          pinned: field === "trashed" && targetVal ? false : field === "pinned" ? targetVal : n.pinned,
          trashed_at: field === "trashed" ? (targetVal ? now : null) : n.trashed_at,
          updated_at: now,
        };
      })
    );
    setNotes(nextList);
    await saveStoredNotes(nextList);
    setSelectedIds([]);
    triggerAutoSync();
  };

  const batchToggleFlag = (field: "pinned" | "favorite" | "trashed") => {
    if (selectedIds.length === 0) return;
    if (field === "trashed" && quickFilter !== "trash") {
      const count = selectedIds.length;
      Alert.alert(
        `Excluir ${count} ${count === 1 ? "nota" : "notas"}?`,
        count === 1
          ? "A nota selecionada será movida para a lixeira."
          : `As ${count} notas selecionadas serão movidas para a lixeira.`,
        [
          { text: "Cancelar", style: "cancel" },
          {
            text: "Excluir",
            style: "destructive",
            onPress: () => {
              performBatchToggleFlag("trashed");
            },
          },
        ]
      );
      return;
    }
    performBatchToggleFlag(field);
  };

  const toggleLockActiveNote = async () => {
    if (!activeNote) return;
    tapHaptic();
    if (!config?.vault_verifier || !vaultSessionKey) {
      setActiveNoteId(null);
      setActiveTab("profile");
      Alert.alert("Cofre", "Configure ou desbloqueie a senha do cofre na aba Perfil.");
      return;
    }
    const now = new Date().toISOString();
    if (!activeNote.locked) {
      const encrypted = encryptText(vaultSessionKey, editorBody);
      const updated: StoredNoteRecord = {
        ...activeNote,
        title: editorTitle.trim() || deriveTitle(editorBody),
        locked: true,
        raw_body: encrypted,
        updated_at: now,
      };
      const nextList = sortNotes(notes.map((n) => (n.id === updated.id ? updated : n)));
      setNotes(nextList);
      await saveStoredNotes(nextList);
      triggerAutoSync();
    } else {
      const plain = decryptText(vaultSessionKey, activeNote.raw_body);
      const updated: StoredNoteRecord = {
        ...activeNote,
        locked: false,
        raw_body: plain,
        updated_at: now,
      };
      const nextList = sortNotes(notes.map((n) => (n.id === updated.id ? updated : n)));
      setNotes(nextList);
      await saveStoredNotes(nextList);
      setEditorBody(plain);
      triggerAutoSync();
    }
  };

  const handleUnlockNoteSubmit = () => {
    if (!activeNote) return;
    if (config?.vault_verifier && !verifyPassword(unlockInput, config.vault_verifier)) {
      setUnlockError("Senha incorreta");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      return;
    }
    try {
      const plain = decryptText(unlockInput, activeNote.raw_body);
      setVaultSessionKey(unlockInput);
      setEditorTitle(activeNote.title === "Nota sem título" && !plain ? "" : activeNote.title);
      setEditorBody(plain);
      setUnlockInput("");
      setUnlockError(null);
    } catch (err: any) {
      setUnlockError(err?.message || "Senha incorreta");
    }
  };

  const handleSyncNow = async (isPullToRefresh = false) => {
    if (!config || !isLoggedIn(config)) {
      setRefreshing(false);
      return;
    }
    if (syncStatus === "syncing") return;
    if (!isPullToRefresh) tapHaptic();
    setSyncStatus("syncing");
    try {
      const res = await runDeltaSync();
      setConfig(res.config);
      setNotes(res.notes);
      setFolders(await loadFolders(res.notes));
      setSyncStatus("ok");
    } catch {
      setSyncStatus("error");
    } finally {
      setRefreshing(false);
    }
  };

  const handleAuthAction = async (mode: "login" | "signup") => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const nextCfg = await supabaseAuth(mode, authEmail.trim(), authPassword, authUrl, authKey);
      setConfig(nextCfg);
      setSyncStatus("syncing");
      const res = await runDeltaSync();
      setConfig(res.config);
      setNotes(res.notes);
      setFolders(await loadFolders(res.notes));
      setSyncStatus("ok");
    } catch (err: any) {
      setAuthError(err?.message || "Erro na autenticação");
      setSyncStatus("error");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    tapHaptic();
    const nextCfg = await supabaseLogout();
    setConfig(nextCfg);
    setSyncStatus("idle");
  };

  const handleSaveVaultPassword = async () => {
    if (!config) return;
    setVaultSetupMsg(null);
    if (vaultNewPwd.length < 4) {
      setVaultSetupMsg("Use pelo menos 4 caracteres");
      return;
    }
    if (config.vault_verifier && !verifyPassword(vaultOldPwd, config.vault_verifier)) {
      setVaultSetupMsg("Senha atual incorreta");
      return;
    }
    try {
      if (config.vault_verifier) {
        const reencrypted = notes.map((n) => {
          if (!n.locked) return n;
          const plain = decryptText(vaultOldPwd, n.raw_body);
          return {
            ...n,
            raw_body: encryptText(vaultNewPwd, plain),
            updated_at: new Date().toISOString(),
          };
        });
        setNotes(reencrypted);
        await saveStoredNotes(reencrypted);
      }
      const verifier = createVerifier(vaultNewPwd);
      const nextCfg: MobileConfig = { ...config, vault_verifier: verifier };
      setConfig(nextCfg);
      await saveMobileConfig(nextCfg);
      setVaultSessionKey(vaultNewPwd);
      setVaultNewPwd("");
      setVaultOldPwd("");
      setVaultSetupMsg("Senha do cofre salva");
      triggerAutoSync(nextCfg);
    } catch (err: any) {
      setVaultSetupMsg(err?.message || "Erro ao salvar cofre");
    }
  };

  const handleCreateOrAssignFolder = async () => {
    const clean = newFolderInput.trim().replace(/^\/+|\/+$/g, "");
    if (!clean) return;
    tapHaptic();
    await addCustomFolder(clean);
    if (assignFolderForNote && activeNote) {
      const updated: StoredNoteRecord = {
        ...activeNote,
        folder: clean,
        updated_at: new Date().toISOString(),
      };
      const nextList = sortNotes(notes.map((n) => (n.id === activeNote.id ? updated : n)));
      setNotes(nextList);
      await saveStoredNotes(nextList);
      setFolders(await loadFolders(nextList));
      triggerAutoSync();
    } else {
      setFolders(await loadFolders(notes));
    }
    setNewFolderInput("");
    setActiveModal(null);
  };

  const handleRenameFolderSubmit = async () => {
    const clean = newFolderInput.trim().replace(/^\/+|\/+$/g, "");
    if (!renamingFolder || !clean || clean === renamingFolder) {
      setActiveModal(null);
      return;
    }
    tapHaptic();
    await renameCustomFolder(renamingFolder, clean);
    const nextList = sortNotes(
      notes.map((n) => {
        if (n.folder === renamingFolder) return { ...n, folder: clean, updated_at: new Date().toISOString() };
        if (n.folder.startsWith(`${renamingFolder}/`)) {
          return { ...n, folder: `${clean}${n.folder.slice(renamingFolder.length)}`, updated_at: new Date().toISOString() };
        }
        return n;
      })
    );
    setNotes(nextList);
    await saveStoredNotes(nextList);
    setFolders(await loadFolders(nextList));
    if (currentFolder === renamingFolder) setCurrentFolder(clean);
    setRenamingFolder(null);
    setNewFolderInput("");
    setActiveModal(null);
    triggerAutoSync();
  };

  const handleDeleteFolder = (folderName: string) => {
    Alert.alert(
      `Excluir pasta “${folderName}”?`,
      "As notas dentro dela serão movidas para Notas.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Excluir",
          style: "destructive",
          onPress: async () => {
            tapHaptic(Haptics.ImpactFeedbackStyle.Medium);
            await removeCustomFolder(folderName);
            const nextList = sortNotes(
              notes.map((n) =>
                n.folder === folderName || n.folder.startsWith(`${folderName}/`)
                  ? { ...n, folder: "", updated_at: new Date().toISOString() }
                  : n
              )
            );
            setNotes(nextList);
            await saveStoredNotes(nextList);
            setFolders(await loadFolders(nextList));
            if (currentFolder === folderName) setCurrentFolder(null);
            triggerAutoSync();
          },
        },
      ]
    );
  };

  // Derived Data
  const counts = useMemo(() => {
    let all = 0, favorites = 0, tasks = 0, locked = 0, trash = 0;
    const byFolder: Record<string, number> = {};
    for (const n of notes) {
      if (n.calendar_backup_of) continue;
      if (n.trashed) { trash++; continue; }
      all++;
      if (n.favorite) favorites++;
      if (n.locked) locked++;
      if (!n.locked && /^\s*[-*]\s+\[ \]\s+/m.test(n.raw_body)) tasks++;
      if (n.folder) byFolder[n.folder] = (byFolder[n.folder] || 0) + 1;
    }
    return { all, favorites, tasks, locked, trash, byFolder };
  }, [notes]);

  const visibleNotes = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (n.calendar_backup_of) return false;
      if (quickFilter === "trash") return n.trashed;
      if (n.trashed) return false;
      if (quickFilter === "favorites" && !n.favorite) return false;
      if (quickFilter === "locked" && !n.locked) return false;
      if (quickFilter === "tasks" && (n.locked || !/^\s*[-*]\s+\[ \]\s+/m.test(n.raw_body))) return false;
      if (q) {
        const hit =
          (n.title || "").toLowerCase().includes(q) ||
          (n.folder || "").toLowerCase().includes(q) ||
          (!n.locked && (n.raw_body || "").toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [notes, quickFilter, deferredSearchQuery]);

  const pinnedNotes = useMemo(
    () => (quickFilter === "trash" || deferredSearchQuery.trim() ? [] : visibleNotes.filter((n) => n.pinned)),
    [visibleNotes, quickFilter, deferredSearchQuery]
  );

  const groupedNotes = useMemo(() => {
    const base =
      quickFilter === "trash" || deferredSearchQuery.trim()
        ? visibleNotes
        : visibleNotes.filter((n) => !n.pinned);
    return groupNotesByDate(base);
  }, [visibleNotes, quickFilter, deferredSearchQuery]);

  // Flush active draft immediately when app moves to background (Apple Notes zero-loss behavior)
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active" && activeNoteId && activeDecoded.unlocked) {
        if (saveTimerRef.current) {
          clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        persistNoteDraft(activeNoteId, editorTitle, editorBody);
      }
    });
    return () => sub.remove();
  }, [activeNoteId, activeDecoded.unlocked, editorTitle, editorBody, persistNoteDraft]);

  // Calendar Data
  const calendarDatesWithNotes = useMemo(() => {
    const set = new Set<string>();
    for (const n of notes) {
      if (!n.trashed && n.calendar_date) set.add(n.calendar_date);
    }
    return set;
  }, [notes]);

  const notesForSelectedDay = useMemo(
    () => notes.filter((n) => !n.trashed && !n.calendar_backup_of && n.calendar_date === selectedCalDate),
    [notes, selectedCalDate]
  );

  const notesInCurrentFolder = useMemo(
    () =>
      notes.filter(
        (n) => !n.trashed && !n.calendar_backup_of && (n.folder || "") === (currentFolder || "")
      ),
    [notes, currentFolder]
  );

  const loggedIn = config ? isLoggedIn(config) : false;
  const multiSelectMode = selectedIds.length > 0;
  const dockBottom = Math.max(12, insets.bottom + 4);
  const contentBottomPad = dockBottom + 78;

  const backLabelForEditor = useMemo(() => {
    if (activeTab === "calendar") return "Calendário";
    if (activeTab === "folders") return currentFolder ? currentFolder.split("/").pop() || "Pastas" : "Pastas";
    if (quickFilter === "trash") return "Lixeira";
    return "Notas";
  }, [activeTab, currentFolder, quickFilter]);

  const daysInCalMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const firstWeekday = new Date(calYear, calMonth, 1).getDay();
  const todayKey = getTodayDateKey();

  return (
    <View style={styles.root}>
      <StatusBar style={tokens.dark ? "light" : "dark"} />
      <LiquidAmbientBackdrop tokens={tokens} />

      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: "transparent" }]}
        edges={["top", "left", "right"]}
      >
        {activeNote ? (
          <CraftEditor
            note={activeNote}
            unlocked={activeDecoded.unlocked}
            backLabel={backLabelForEditor}
            editorTitle={editorTitle}
            editorBody={editorBody}
            autoFocusTitle={autoFocusEditorTitle}
            onSaveNow={() => {
              if (activeNoteId && activeDecoded.unlocked) {
                persistNoteDraft(activeNoteId, editorTitle, editorBody);
              }
            }}
            editorFont={config?.editorFont || "sans"}
            lineSpacing={config?.lineSpacing || "comfortable"}
            defaultPaperColor={config?.defaultPaperColor || ""}
            defaultPaperTexture={config?.defaultPaperTexture || "none"}
            defaultPaperWidth={config?.defaultPaperWidth || "standard"}
            defaultBackdropColor={config?.defaultBackdropColor || ""}
            defaultBackdropTexture={config?.defaultBackdropTexture || "none"}
            tokens={tokens}
            reduceTransparency={reduceTransparency}
            reduceMotion={reduceMotion}
            bottomInset={insets.bottom}
            unlockInput={unlockInput}
            unlockError={unlockError}
            onChangeUnlockInput={setUnlockInput}
            onSubmitUnlock={handleUnlockNoteSubmit}
            onChangeTitle={handleTitleChange}
            onChangeBody={handleBodyChange}
            onBack={closeEditor}
            onOpenFolderPicker={() => {
              setAssignFolderForNote(true);
              setNewFolderInput(activeNote.folder || "");
              setActiveModal("folder");
            }}
            onToggleFlag={(field) => toggleSingleNoteFlag(activeNote.id, field)}
            onToggleLock={toggleLockActiveNote}
            onDeletePermanent={() => deleteNotePermanently(activeNote.id)}
            onChangeNotePaper={handleChangeNotePaper}
          />
        ) : (
          <View style={styles.flexOne}>
            {/* ==============================================================
                TAB 1: NOTAS (Virtualized Apple Notes-style SectionList)
               ============================================================== */}
            {activeTab === "notes" && (
              <SectionList
                style={styles.flexOne}
                sections={groupedNotes}
                keyExtractor={(item) => item.id}
                stickySectionHeadersEnabled={false}
                keyboardDismissMode="on-drag"
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                initialNumToRender={14}
                maxToRenderPerBatch={12}
                windowSize={7}
                contentContainerStyle={[styles.scrollPage, { paddingBottom: contentBottomPad }]}
                refreshControl={
                  loggedIn ? (
                    <RefreshControl
                      refreshing={refreshing}
                      onRefresh={() => {
                        setRefreshing(true);
                        handleSyncNow(true);
                      }}
                      tintColor={tokens.textSecondary}
                    />
                  ) : undefined
                }
                ListHeaderComponent={
                  <>
                    {/* Compact Header Row */}
                    <View style={styles.compactHeaderRow}>
                      <View style={styles.headerTitleGroup}>
                        <Text style={[styles.screenTitle, { color: tokens.textPrimary }]}>
                          {multiSelectMode
                            ? `${selectedIds.length} selecionadas`
                            : quickFilter === "trash"
                              ? "Lixeira"
                              : "Notas"}
                        </Text>
                        <Text style={[styles.countMono, { color: tokens.textTertiary }]}>
                          {visibleNotes.length}
                        </Text>
                      </View>
                      {multiSelectMode ? (
                        <Pressable onPress={() => setSelectedIds([])} hitSlop={10}>
                          <Text style={[styles.actionLink, { color: tokens.accent }]}>Concluir</Text>
                        </Pressable>
                      ) : quickFilter === "trash" ? (
                        <Pressable onPress={() => setQuickFilter("all")} hitSlop={10}>
                          <Text style={[styles.actionLink, { color: tokens.accent }]}>Voltar</Text>
                        </Pressable>
                      ) : null}
                    </View>

                    {/* Compact Inline Search */}
                    <View style={[styles.searchFieldBox, { backgroundColor: tokens.elevated }]}>
                      <Ionicons name="search" size={16} color={tokens.textTertiary} />
                      <TextInput
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholder="Buscar"
                        placeholderTextColor={tokens.textTertiary}
                        returnKeyType="search"
                        autoCorrect={false}
                        style={[styles.searchInput, { color: tokens.textPrimary }]}
                      />
                      {searchQuery.length > 0 && (
                        <Pressable onPress={() => setSearchQuery("")} hitSlop={8}>
                          <Ionicons name="close-circle" size={16} color={tokens.textTertiary} />
                        </Pressable>
                      )}
                    </View>

                    {/* Liquid Glass Section Selector */}
                    {quickFilter !== "trash" && (
                      <LiquidGlassCapsule
                        tokens={tokens}
                        reduceTransparency={reduceTransparency}
                        radius={18}
                        style={{ marginHorizontal: 16, marginBottom: 16 }}
                        contentStyle={{ padding: 4 }}
                      >
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={{ gap: 4, alignItems: "center" }}
                        >
                          {(
                            [
                              { id: "all", label: "Todas", count: counts.all },
                              { id: "favorites", label: "Favoritas", count: counts.favorites },
                              { id: "tasks", label: "Tarefas", count: counts.tasks },
                              { id: "locked", label: "Cofre", count: counts.locked },
                            ] as const
                          ).map((chip) => {
                            const active = quickFilter === chip.id;
                            return (
                              <Pressable
                                key={chip.id}
                                onPress={() => {
                                  tapHaptic();
                                  setQuickFilter(chip.id);
                                }}
                                style={[
                                  styles.filterChip,
                                  {
                                    backgroundColor: active
                                      ? tokens.dark
                                        ? "rgba(255,255,255,0.18)"
                                        : "rgba(255,255,255,0.92)"
                                      : "transparent",
                                    borderColor: active
                                      ? tokens.dark
                                        ? "rgba(255,255,255,0.22)"
                                        : "rgba(255,255,255,0.96)"
                                      : "transparent",
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.filterChipLabel,
                                    {
                                      color: active ? tokens.textPrimary : tokens.textSecondary,
                                      fontWeight: active ? "600" : "500",
                                    },
                                  ]}
                                >
                                  {chip.label}
                                </Text>
                                {chip.count > 0 && (
                                  <Text
                                    style={[
                                      styles.filterChipCount,
                                      { color: active ? tokens.accent : tokens.textTertiary },
                                    ]}
                                  >
                                    {chip.count}
                                  </Text>
                                )}
                              </Pressable>
                            );
                          })}
                        </ScrollView>
                      </LiquidGlassCapsule>
                    )}

                    {/* Collapsible Pinned Section (Apple Notes style) */}
                    {pinnedNotes.length > 0 && (
                      <View style={styles.sectionBlock}>
                        <Pressable
                          onPress={() => {
                            tapHaptic();
                            setPinnedCollapsed((v) => !v);
                          }}
                          style={styles.collapsibleSectionHeader}
                        >
                          <Text style={[styles.sectionLabel, { color: tokens.textSecondary, marginBottom: 0 }]}>
                            Fixadas ({pinnedNotes.length})
                          </Text>
                          <Ionicons
                            name={pinnedCollapsed ? "chevron-forward" : "chevron-down"}
                            size={15}
                            color={tokens.textTertiary}
                          />
                        </Pressable>
                        {!pinnedCollapsed && (
                          <View style={[styles.pinnedGrid, { marginTop: 8 }]}>
                            {Array.from({ length: Math.ceil(pinnedNotes.length / 2) }).map((_, rowIdx) => {
                              const left = pinnedNotes[rowIdx * 2];
                              const right = pinnedNotes[rowIdx * 2 + 1];
                              return (
                                <View key={left.id} style={styles.pinnedGridRow}>
                                  <CraftPinnedCard
                                    note={left}
                                    tokens={tokens}
                                    selected={selectedIds.includes(left.id)}
                                    multiSelectMode={multiSelectMode}
                                    onPress={() =>
                                      multiSelectMode ? toggleSelectNote(left.id) : openNote(left)
                                    }
                                    onLongPress={() => toggleSelectNote(left.id)}
                                  />
                                  {right ? (
                                    <CraftPinnedCard
                                      note={right}
                                      tokens={tokens}
                                      selected={selectedIds.includes(right.id)}
                                      multiSelectMode={multiSelectMode}
                                      onPress={() =>
                                        multiSelectMode ? toggleSelectNote(right.id) : openNote(right)
                                      }
                                      onLongPress={() => toggleSelectNote(right.id)}
                                    />
                                  ) : (
                                    <View style={styles.flexOne} />
                                  )}
                                </View>
                              );
                            })}
                          </View>
                        )}
                      </View>
                    )}
                  </>
                }
                ListEmptyComponent={
                  pinnedNotes.length === 0 ? (
                    <View style={[styles.emptyBox, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
                      <Text style={[styles.emptyTitle, { color: tokens.textPrimary }]}>
                        {quickFilter === "trash" ? "Lixeira vazia" : "Nenhuma nota"}
                      </Text>
                      <Text style={[styles.emptyDesc, { color: tokens.textSecondary }]}>
                        {quickFilter === "trash"
                          ? "Notas apagadas aparecem aqui."
                          : "Toque no botão abaixo para escrever."}
                      </Text>
                    </View>
                  ) : undefined
                }
                renderSectionHeader={({ section }) => (
                  <View style={styles.virtualSectionHead}>
                    <Text style={[styles.sectionLabel, { color: tokens.textSecondary }]}>
                      {quickFilter === "trash" ? "Apagadas" : section.title}
                    </Text>
                  </View>
                )}
                renderItem={({ item, index, section }) => {
                  const isFirst = index === 0;
                  const isLast = index === section.data.length - 1;
                  return (
                    <View
                      style={[
                        styles.virtualRowWrap,
                        {
                          borderColor: tokens.border,
                          borderTopWidth: isFirst ? StyleSheet.hairlineWidth : 0,
                          borderBottomWidth: isLast ? StyleSheet.hairlineWidth : 0,
                          borderTopLeftRadius: isFirst ? 14 : 0,
                          borderTopRightRadius: isFirst ? 14 : 0,
                          borderBottomLeftRadius: isLast ? 14 : 0,
                          borderBottomRightRadius: isLast ? 14 : 0,
                          marginBottom: isLast ? 16 : 0,
                        },
                      ]}
                    >
                      <SwipeableNoteRow
                        note={item}
                        tokens={tokens}
                        isFirst={isFirst}
                        isLast={isLast}
                        selected={selectedIds.includes(item.id)}
                        multiSelectMode={multiSelectMode}
                        inTrash={quickFilter === "trash"}
                        onPress={() =>
                          multiSelectMode ? toggleSelectNote(item.id) : openNote(item)
                        }
                        onLongPress={() => toggleSelectNote(item.id)}
                        onTogglePin={() => toggleSingleNoteFlag(item.id, "pinned")}
                        onTrashOrRestore={() => toggleSingleNoteFlag(item.id, "trashed")}
                      />
                    </View>
                  );
                }}
              />
            )}

            {/* ==============================================================
                TAB 2: CALENDÁRIO (Monthly grid with dots + day notes; + creates in selected day)
               ============================================================== */}
            {activeTab === "calendar" && (
              <ScrollView
                style={styles.flexOne}
                contentContainerStyle={[styles.scrollPage, { paddingBottom: contentBottomPad }]}
                showsVerticalScrollIndicator={false}
              >
                <View style={styles.compactHeaderRow}>
                  <Text style={[styles.screenTitle, { color: tokens.textPrimary }]}>Calendário</Text>
                  <Pressable
                    onPress={() => {
                      tapHaptic();
                      const now = new Date();
                      setCalYear(now.getFullYear());
                      setCalMonth(now.getMonth());
                      setSelectedCalDate(todayKey);
                    }}
                    hitSlop={10}
                  >
                    <Text style={[styles.actionLink, { color: tokens.accent }]}>Hoje</Text>
                  </Pressable>
                </View>

                <View style={[styles.calCard, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
                  <View style={styles.calHeaderRow}>
                    <Pressable
                      onPress={() => {
                        tapHaptic();
                        if (calMonth === 0) { setCalMonth(11); setCalYear((y) => y - 1); }
                        else setCalMonth((m) => m - 1);
                      }}
                      hitSlop={10}
                      style={styles.calArrowBtn}
                    >
                      <Ionicons name="chevron-back" size={18} color={tokens.textPrimary} />
                    </Pressable>
                    <Text style={[styles.calMonthTitle, { color: tokens.textPrimary }]}>
                      {PT_MONTHS[calMonth]} {calYear}
                    </Text>
                    <Pressable
                      onPress={() => {
                        tapHaptic();
                        if (calMonth === 11) { setCalMonth(0); setCalYear((y) => y + 1); }
                        else setCalMonth((m) => m + 1);
                      }}
                      hitSlop={10}
                      style={styles.calArrowBtn}
                    >
                      <Ionicons name="chevron-forward" size={18} color={tokens.textPrimary} />
                    </Pressable>
                  </View>

                  <View style={styles.calWeekRow}>
                    {["D", "S", "T", "Q", "Q", "S", "S"].map((w, i) => (
                      <Text key={i} style={[styles.calWeekText, { color: tokens.textTertiary }]}>
                        {w}
                      </Text>
                    ))}
                  </View>

                  <View style={styles.calDaysGrid}>
                    {Array.from({ length: firstWeekday }).map((_, i) => (
                      <View key={`sp-${i}`} style={styles.calDayCell} />
                    ))}
                    {Array.from({ length: daysInCalMonth }).map((_, idx) => {
                      const d = idx + 1;
                      const key = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                      const isSelected = key === selectedCalDate;
                      const isToday = key === todayKey;
                      const hasNote = calendarDatesWithNotes.has(key);
                      return (
                        <Pressable
                          key={key}
                          onPress={() => {
                            tapHaptic();
                            setSelectedCalDate(key);
                          }}
                          style={[
                            styles.calDayCell,
                            isToday && !isSelected && { borderWidth: 1, borderColor: tokens.border },
                            isSelected && { backgroundColor: tokens.primaryBtnBg },
                          ]}
                        >
                          <Text
                            style={[
                              styles.calDayNum,
                              {
                                color: isSelected ? tokens.primaryBtnText : tokens.textPrimary,
                                fontWeight: isSelected || isToday ? "600" : "400",
                              },
                            ]}
                          >
                            {d}
                          </Text>
                          {hasNote && (
                            <View
                              style={[
                                styles.calDayDot,
                                { backgroundColor: isSelected ? tokens.primaryBtnText : tokens.accent },
                              ]}
                            />
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.sectionBlock}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={[styles.sectionLabel, { color: tokens.textSecondary }]}>
                      {selectedCalDate === todayKey
                        ? `Hoje · ${formatCalendarDateParts(selectedCalDate).day} ${formatCalendarDateParts(selectedCalDate).monthShort}`
                        : formatCalendarDateLong(selectedCalDate)}
                    </Text>
                    <Pressable
                      onPress={() => createContextualNote(CALENDAR_FOLDER, selectedCalDate)}
                      hitSlop={8}
                    >
                      <Text style={[styles.actionLink, { color: tokens.accent }]}>+ Nota neste dia</Text>
                    </Pressable>
                  </View>

                  {notesForSelectedDay.length === 0 ? (
                    <View style={[styles.emptyBox, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
                      <Text style={[styles.emptyDesc, { color: tokens.textSecondary }]}>
                        Nenhuma nota nesta data. Toque no botão abaixo para criar.
                      </Text>
                    </View>
                  ) : (
                    <View style={[styles.groupedCard, { borderColor: tokens.border }]}>
                      {notesForSelectedDay.map((item, idx) => (
                        <SwipeableNoteRow
                          key={item.id}
                          note={item}
                          tokens={tokens}
                          isFirst={idx === 0}
                          isLast={idx === notesForSelectedDay.length - 1}
                          selected={false}
                          multiSelectMode={false}
                          onPress={() => openNote(item)}
                          onLongPress={() => {}}
                          onTogglePin={() => toggleSingleNoteFlag(item.id, "pinned")}
                          onTrashOrRestore={() => toggleSingleNoteFlag(item.id, "trashed")}
                        />
                      ))}
                    </View>
                  )}
                </View>
              </ScrollView>
            )}

            {/* ==============================================================
                TAB 3: PASTAS (Browse folders & files, organize folders, create in current folder)
               ============================================================== */}
            {activeTab === "folders" && (
              <ScrollView
                style={styles.flexOne}
                contentContainerStyle={[styles.scrollPage, { paddingBottom: contentBottomPad }]}
                showsVerticalScrollIndicator={false}
              >
                <View style={styles.compactHeaderRow}>
                  <View style={styles.headerTitleGroup}>
                    {currentFolder !== null && (
                      <Pressable
                        onPress={() => {
                          tapHaptic();
                          setCurrentFolder(null);
                        }}
                        hitSlop={10}
                        style={styles.inlineBackBtn}
                      >
                        <Ionicons name="chevron-back" size={20} color={tokens.accent} />
                      </Pressable>
                    )}
                    <Text style={[styles.screenTitle, { color: tokens.textPrimary }]} numberOfLines={1}>
                      {currentFolder ? currentFolder.split("/").pop() : "Pastas"}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => {
                      tapHaptic();
                      setAssignFolderForNote(false);
                      setNewFolderInput(currentFolder ? `${currentFolder}/` : "");
                      setActiveModal("folder");
                    }}
                    hitSlop={10}
                  >
                    <Text style={[styles.actionLink, { color: tokens.accent }]}>+ Pasta</Text>
                  </Pressable>
                </View>

                {currentFolder === null ? (
                  <>
                    {/* Folders List with organize actions (rename / delete) */}
                    <View style={styles.sectionBlock}>
                      <Text style={[styles.sectionLabel, { color: tokens.textSecondary }]}>Pastas</Text>
                      {folders.length === 0 ? (
                        <View style={[styles.emptyBox, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
                          <Text style={[styles.emptyDesc, { color: tokens.textSecondary }]}>
                            Crie pastas para organizar seus projetos.
                          </Text>
                        </View>
                      ) : (
                        <View style={[styles.groupedCard, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
                          {folders.map((f, idx) => (
                            <View key={f}>
                              <Pressable
                                onPress={() => {
                                  tapHaptic();
                                  setCurrentFolder(f);
                                }}
                                onLongPress={() => {
                                  Alert.alert(f, "Organizar pasta", [
                                    {
                                      text: "Renomear",
                                      onPress: () => {
                                        setRenamingFolder(f);
                                        setNewFolderInput(f);
                                        setActiveModal("renameFolder");
                                      },
                                    },
                                    {
                                      text: "Excluir pasta",
                                      style: "destructive",
                                      onPress: () => handleDeleteFolder(f),
                                    },
                                    { text: "Cancelar", style: "cancel" },
                                  ]);
                                }}
                                style={({ pressed }) => [
                                  styles.folderRow,
                                  { backgroundColor: pressed ? tokens.surfacePressed : "transparent" },
                                ]}
                              >
                                <Ionicons
                                  name={f === CALENDAR_FOLDER ? "calendar-outline" : "folder-outline"}
                                  size={19}
                                  color={tokens.accent}
                                />
                                <Text style={[styles.folderRowLabel, { color: tokens.textPrimary }]} numberOfLines={1}>
                                  {f.replace(/\//g, " › ")}
                                </Text>
                                <Text style={[styles.folderRowCount, { color: tokens.textTertiary }]}>
                                  {counts.byFolder[f] || 0}
                                </Text>
                                <Ionicons name="chevron-forward" size={15} color={tokens.textTertiary} />
                              </Pressable>
                              {idx < folders.length - 1 && (
                                <View style={[styles.folderHairline, { backgroundColor: tokens.separator }]} />
                              )}
                            </View>
                          ))}
                        </View>
                      )}
                    </View>

                    {/* Root Files */}
                    <View style={styles.sectionBlock}>
                      <Text style={[styles.sectionLabel, { color: tokens.textSecondary }]}>
                        Arquivos na raiz ({notesInCurrentFolder.length})
                      </Text>
                      {notesInCurrentFolder.length > 0 && (
                        <View style={[styles.groupedCard, { borderColor: tokens.border }]}>
                          {notesInCurrentFolder.map((item, idx) => (
                            <SwipeableNoteRow
                              key={item.id}
                              note={item}
                              tokens={tokens}
                              isFirst={idx === 0}
                              isLast={idx === notesInCurrentFolder.length - 1}
                              selected={false}
                              multiSelectMode={false}
                              onPress={() => openNote(item)}
                              onLongPress={() => {}}
                              onTogglePin={() => toggleSingleNoteFlag(item.id, "pinned")}
                              onTrashOrRestore={() => toggleSingleNoteFlag(item.id, "trashed")}
                            />
                          ))}
                        </View>
                      )}
                    </View>
                  </>
                ) : (
                  <View style={styles.sectionBlock}>
                    {notesInCurrentFolder.length === 0 ? (
                      <View style={[styles.emptyBox, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
                        <Text style={[styles.emptyDesc, { color: tokens.textSecondary }]}>
                          Pasta vazia. Toque no botão abaixo para criar uma nota aqui.
                        </Text>
                      </View>
                    ) : (
                      <View style={[styles.groupedCard, { borderColor: tokens.border }]}>
                        {notesInCurrentFolder.map((item, idx) => (
                          <SwipeableNoteRow
                            key={item.id}
                            note={item}
                            tokens={tokens}
                            isFirst={idx === 0}
                            isLast={idx === notesInCurrentFolder.length - 1}
                            selected={false}
                            multiSelectMode={false}
                            onPress={() => openNote(item)}
                            onLongPress={() => {}}
                            onTogglePin={() => toggleSingleNoteFlag(item.id, "pinned")}
                            onTrashOrRestore={() => toggleSingleNoteFlag(item.id, "trashed")}
                          />
                        ))}
                      </View>
                    )}
                  </View>
                )}
              </ScrollView>
            )}

            {/* ==============================================================
                TAB 4: PERFIL (All Settings, Zen Textures, Paper Defaults, Sync & Vault)
               ============================================================== */}
            {activeTab === "profile" && (
              <ScrollView
                style={styles.flexOne}
                contentContainerStyle={[styles.scrollPage, { paddingBottom: contentBottomPad }]}
                showsVerticalScrollIndicator={false}
              >
                <View style={styles.compactHeaderRow}>
                  <Text style={[styles.screenTitle, { color: tokens.textPrimary }]}>Perfil</Text>
                </View>

                {/* Account & Cloud Sync */}
                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionLabel, { color: tokens.textSecondary }]}>Conta e nuvem</Text>
                  <View style={[styles.settingsCard, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
                    {loggedIn ? (
                      <>
                        <Text style={[styles.settingsRowTitle, { color: tokens.textPrimary }]}>
                          {config?.sync_email}
                        </Text>
                        <View style={styles.switchRow}>
                          <Text style={[styles.settingsSub, { color: tokens.textSecondary }]}>
                            Sincronização automática
                          </Text>
                          <LiquidGlassSwitch
                            value={Boolean(config?.sync_auto)}
                            onValueChange={(v) => {
                              tapHaptic();
                              updateConfig({ sync_auto: v });
                            }}
                            tokens={tokens}
                            reduceTransparency={reduceTransparency}
                          />
                        </View>
                        <View style={styles.inlineBtnsRow}>
                          <Pressable
                            onPress={() => handleSyncNow(false)}
                            style={[styles.primarySmallBtn, { backgroundColor: tokens.primaryBtnBg }]}
                          >
                            {syncStatus === "syncing" ? (
                              <ActivityIndicator size="small" color={tokens.primaryBtnText} />
                            ) : (
                              <Text style={[styles.primarySmallBtnText, { color: tokens.primaryBtnText }]}>
                                Sincronizar agora
                              </Text>
                            )}
                          </Pressable>
                          <Pressable
                            onPress={handleLogout}
                            style={[styles.secondarySmallBtn, { borderColor: tokens.border }]}
                          >
                            <Text style={[styles.secondarySmallBtnText, { color: tokens.danger }]}>Sair</Text>
                          </Pressable>
                        </View>
                      </>
                    ) : (
                      <>
                        <TextInput
                          value={authUrl}
                          onChangeText={setAuthUrl}
                          placeholder="URL do seu projeto Supabase"
                          placeholderTextColor={tokens.textTertiary}
                          keyboardType="url"
                          autoCapitalize="none"
                          autoCorrect={false}
                          style={[styles.settingsInput, { backgroundColor: tokens.elevated, color: tokens.textPrimary }]}
                        />
                        <TextInput
                          value={authKey}
                          onChangeText={setAuthKey}
                          placeholder="Anon public key"
                          placeholderTextColor={tokens.textTertiary}
                          autoCapitalize="none"
                          autoCorrect={false}
                          style={[styles.settingsInput, { backgroundColor: tokens.elevated, color: tokens.textPrimary }]}
                        />
                        <TextInput
                          value={authEmail}
                          onChangeText={setAuthEmail}
                          placeholder="E-mail"
                          placeholderTextColor={tokens.textTertiary}
                          keyboardType="email-address"
                          autoCapitalize="none"
                          style={[styles.settingsInput, { backgroundColor: tokens.elevated, color: tokens.textPrimary }]}
                        />
                        <TextInput
                          value={authPassword}
                          onChangeText={setAuthPassword}
                          placeholder="Senha"
                          placeholderTextColor={tokens.textTertiary}
                          secureTextEntry
                          style={[styles.settingsInput, { backgroundColor: tokens.elevated, color: tokens.textPrimary }]}
                        />
                        {authError && (
                          <Text style={{ color: tokens.danger, fontSize: 12.5 }}>{authError}</Text>
                        )}
                        <View style={styles.inlineBtnsRow}>
                          <Pressable
                            onPress={() => handleAuthAction("login")}
                            disabled={authBusy}
                            style={[styles.primarySmallBtn, { backgroundColor: tokens.primaryBtnBg }]}
                          >
                            <Text style={[styles.primarySmallBtnText, { color: tokens.primaryBtnText }]}>
                              Entrar
                            </Text>
                          </Pressable>
                          <Pressable
                            onPress={() => handleAuthAction("signup")}
                            disabled={authBusy}
                            style={[styles.secondarySmallBtn, { borderColor: tokens.border }]}
                          >
                            <Text style={[styles.secondarySmallBtnText, { color: tokens.textPrimary }]}>
                              Criar conta
                            </Text>
                          </Pressable>
                        </View>
                      </>
                    )}
                  </View>
                </View>

                {/* Pre-defined Themes Only (clean, zero over-customization on phone) */}
                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionLabel, { color: tokens.textSecondary }]}>Tema</Text>
                  <View style={[styles.settingsCard, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
                    <SegmentedControl
                      tokens={tokens}
                      value={config?.theme || "system"}
                      onChange={(next) => {
                        tapHaptic();
                        updateConfig({ theme: next });
                      }}
                      options={[
                        { id: "system", label: "Sistema" },
                        { id: "light", label: "Claro" },
                        { id: "dark", label: "Escuro" },
                      ]}
                    />

                    <View style={styles.paletteRow}>
                      {(Object.keys(PALETTES) as PaletteId[]).map((pid) => {
                        const p = PALETTES[pid];
                        const active = (config?.paletteId || "neutral") === pid;
                        return (
                          <Pressable
                            key={pid}
                            onPress={() => {
                              tapHaptic();
                              updateConfig({ paletteId: pid });
                            }}
                            style={[
                              styles.paletteChip,
                              {
                                backgroundColor: active ? tokens.accentSoft : tokens.codeBg,
                                borderColor: active ? tokens.accent : tokens.border,
                              },
                            ]}
                          >
                            <View style={[styles.swatchDot, { backgroundColor: p.swatch }]} />
                            <Text style={[styles.paletteChipText, { color: tokens.textPrimary }]}>
                              {p.name}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                </View>

                {/* Vault AES-256-GCM */}
                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionLabel, { color: tokens.textSecondary }]}>Cofre</Text>
                  <View style={[styles.settingsCard, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
                    {config?.vault_verifier ? (
                      <TextInput
                        value={vaultOldPwd}
                        onChangeText={setVaultOldPwd}
                        placeholder="Senha atual do cofre"
                        placeholderTextColor={tokens.textTertiary}
                        secureTextEntry
                        style={[styles.settingsInput, { backgroundColor: tokens.elevated, color: tokens.textPrimary }]}
                      />
                    ) : null}
                    <TextInput
                      value={vaultNewPwd}
                      onChangeText={setVaultNewPwd}
                      placeholder={config?.vault_verifier ? "Nova senha do cofre" : "Criar senha do cofre"}
                      placeholderTextColor={tokens.textTertiary}
                      secureTextEntry
                      style={[styles.settingsInput, { backgroundColor: tokens.elevated, color: tokens.textPrimary }]}
                    />
                    {vaultSetupMsg && (
                      <Text style={{ color: tokens.textSecondary, fontSize: 12.5 }}>{vaultSetupMsg}</Text>
                    )}
                    <Pressable
                      onPress={handleSaveVaultPassword}
                      style={[styles.primarySmallBtn, { backgroundColor: tokens.primaryBtnBg }]}
                    >
                      <Text style={[styles.primarySmallBtnText, { color: tokens.primaryBtnText }]}>
                        Salvar senha do cofre
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {/* Trash shortcut */}
                <View style={styles.sectionBlock}>
                  <Pressable
                    onPress={() => {
                      tapHaptic();
                      setQuickFilter("trash");
                      setActiveTab("notes");
                    }}
                    style={[
                      styles.folderRow,
                      {
                        backgroundColor: tokens.surface,
                        borderColor: tokens.border,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderRadius: 12,
                      },
                    ]}
                  >
                    <Ionicons name="trash-outline" size={19} color={tokens.danger} />
                    <Text style={[styles.folderRowLabel, { color: tokens.textPrimary }]}>Lixeira</Text>
                    <Text style={[styles.folderRowCount, { color: tokens.textTertiary }]}>{counts.trash}</Text>
                    <Ionicons name="chevron-forward" size={15} color={tokens.textTertiary} />
                  </Pressable>
                </View>
              </ScrollView>
            )}

            {/* ==============================================================
                NATIVE iOS LIQUID GLASS FLOATING BOTTOM DOCK + FAST COMPOSE BUTTON
               ============================================================== */}
            <View
              pointerEvents="box-none"
              style={[styles.floatingDockContainer, { bottom: dockBottom }]}
            >
              {multiSelectMode ? (
                <LiquidGlassCapsule
                  tokens={tokens}
                  reduceTransparency={reduceTransparency}
                  style={styles.floatingTabPill}
                  contentStyle={styles.batchBarRow}
                >
                  <Pressable onPress={() => batchToggleFlag("pinned")} style={styles.batchActionBtn}>
                    <Ionicons name="pin-outline" size={20} color={tokens.accent} />
                    <Text style={[styles.batchActionText, { color: tokens.accent }]}>Fixar</Text>
                  </Pressable>
                  <Pressable onPress={() => batchToggleFlag("favorite")} style={styles.batchActionBtn}>
                    <Ionicons name="star-outline" size={20} color={tokens.accent} />
                    <Text style={[styles.batchActionText, { color: tokens.accent }]}>Favoritar</Text>
                  </Pressable>
                  <Pressable onPress={() => batchToggleFlag("trashed")} style={styles.batchActionBtn}>
                    <Ionicons
                      name={quickFilter === "trash" ? "arrow-undo-outline" : "trash-outline"}
                      size={20}
                      color={quickFilter === "trash" ? tokens.ok : tokens.danger}
                    />
                    <Text style={[styles.batchActionText, { color: quickFilter === "trash" ? tokens.ok : tokens.danger }]}>
                      {quickFilter === "trash" ? "Restaurar" : "Apagar"}
                    </Text>
                  </Pressable>
                </LiquidGlassCapsule>
              ) : (
                <>
                  <LiquidGlassCapsule
                    tokens={tokens}
                    reduceTransparency={reduceTransparency}
                    style={styles.floatingTabPill}
                    contentStyle={styles.floatingTabRow}
                  >
                    {(
                      [
                        { id: "notes", label: "Notas", active: "document-text", idle: "document-text-outline" },
                        { id: "calendar", label: "Calendário", active: "calendar", idle: "calendar-outline" },
                        { id: "folders", label: "Pastas", active: "folder", idle: "folder-outline" },
                        { id: "profile", label: "Perfil", active: "person", idle: "person-outline" },
                      ] as const
                    ).map((tab) => {
                      const selected = activeTab === tab.id;
                      return (
                        <Pressable
                          key={tab.id}
                          accessibilityRole="tab"
                          accessibilityState={{ selected }}
                          onPress={() => {
                            tapHaptic();
                            setActiveTab(tab.id);
                          }}
                          style={[
                            styles.glassTabItem,
                            selected && {
                              backgroundColor: tokens.dark
                                ? "rgba(255,255,255,0.12)"
                                : "rgba(0,0,0,0.07)",
                            },
                          ]}
                        >
                          <Ionicons
                            name={selected ? tab.active : tab.idle}
                            size={20}
                            color={selected ? tokens.textPrimary : tokens.textTertiary}
                          />
                          <Text
                            style={[
                              styles.glassTabLabel,
                              {
                                color: selected ? tokens.textPrimary : tokens.textTertiary,
                                fontWeight: selected ? "600" : "500",
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {tab.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </LiquidGlassCapsule>

                  {/* Detached iOS Liquid Glass Circular Compose Button (context-aware!) */}
                  <Pressable
                    onPress={() => createContextualNote()}
                    accessibilityRole="button"
                    accessibilityLabel={
                      activeTab === "calendar"
                        ? "Nova nota nesta data"
                        : activeTab === "folders" && currentFolder
                          ? `Nova nota em ${currentFolder}`
                          : "Nova nota"
                    }
                    style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.92 : 1 }] }]}
                  >
                    <LiquidGlassCapsule
                      tokens={tokens}
                      reduceTransparency={reduceTransparency}
                      radius={28}
                      style={styles.glassComposeCircle}
                      contentStyle={styles.glassComposeInner}
                    >
                      <Ionicons name="create-outline" size={23} color={tokens.accent} />
                    </LiquidGlassCapsule>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        )}
      </SafeAreaView>

      {/* Folder Create / Move Sheet */}
      <BottomSheetModal
        visible={activeModal === "folder"}
        onClose={() => setActiveModal(null)}
        title={assignFolderForNote ? "Mover para pasta" : "Nova pasta"}
        doneLabel="Salvar"
        onDone={handleCreateOrAssignFolder}
        tokens={tokens}
        reduceMotion={reduceMotion}
        bottomInset={insets.bottom}
      >
        <View style={styles.sheetPad}>
          <TextInput
            value={newFolderInput}
            onChangeText={setNewFolderInput}
            placeholder="Nome da pasta (ex.: Trabalho)"
            placeholderTextColor={tokens.textTertiary}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={handleCreateOrAssignFolder}
            style={[styles.settingsInput, { backgroundColor: tokens.elevated, color: tokens.textPrimary }]}
          />
          {assignFolderForNote && folders.length > 0 && (
            <View style={styles.quickFolderChips}>
              {folders.map((f) => (
                <Pressable
                  key={f}
                  onPress={() => setNewFolderInput(f)}
                  style={[styles.paletteChip, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
                >
                  <Ionicons name="folder-outline" size={14} color={tokens.accent} />
                  <Text style={[styles.paletteChipText, { color: tokens.textPrimary }]}>{f}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </BottomSheetModal>

      {/* Rename Folder Sheet */}
      <BottomSheetModal
        visible={activeModal === "renameFolder"}
        onClose={() => setActiveModal(null)}
        title="Renomear pasta"
        doneLabel="Salvar"
        onDone={handleRenameFolderSubmit}
        tokens={tokens}
        reduceMotion={reduceMotion}
        bottomInset={insets.bottom}
      >
        <View style={styles.sheetPad}>
          <TextInput
            value={newFolderInput}
            onChangeText={setNewFolderInput}
            placeholder="Novo nome da pasta"
            placeholderTextColor={tokens.textTertiary}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={handleRenameFolderSubmit}
            style={[styles.settingsInput, { backgroundColor: tokens.elevated, color: tokens.textPrimary }]}
          />
        </View>
      </BottomSheetModal>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <FolioMobileApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safeArea: { flex: 1 },
  flexOne: { flex: 1 },
  scrollPage: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  compactHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 40,
    marginBottom: 8,
  },
  headerTitleGroup: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
    flex: 1,
  },
  inlineBackBtn: {
    marginLeft: -4,
    paddingRight: 4,
  },
  screenTitle: {
    fontSize: 28,
    fontWeight: "600",
    letterSpacing: -0.5,
  },
  countMono: {
    fontSize: 14,
    fontFamily: MONO_FONT,
    fontVariant: ["tabular-nums"],
  },
  actionLink: {
    fontSize: 15,
    fontWeight: "500",
  },
  searchFieldBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 36,
    borderRadius: 10,
    paddingHorizontal: 8,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  collapsibleSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingRight: 4,
  },
  virtualSectionHead: {
    paddingHorizontal: 0,
  },
  virtualRowWrap: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  filterPillsRow: {
    gap: 8,
    paddingBottom: 16,
  },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 30,
    paddingHorizontal: 16,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
  },
  filterChipLabel: {
    fontSize: 13,
    fontWeight: "500",
  },
  filterChipCount: {
    fontSize: 11.5,
    fontFamily: MONO_FONT,
    fontVariant: ["tabular-nums"],
  },
  sectionBlock: {
    marginBottom: 16,
    gap: 8,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: "500",
    paddingHorizontal: 4,
  },
  pinnedGrid: {
    gap: 8,
  },
  pinnedGridRow: {
    flexDirection: "row",
    gap: 8,
  },
  groupedCard: {
    borderRadius: 14,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  emptyBox: {
    borderRadius: 14,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    padding: 24,
    alignItems: "center",
    gap: 4,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "600",
  },
  emptyDesc: {
    fontSize: 13.5,
    textAlign: "center",
  },
  calCard: {
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    marginBottom: 16,
  },
  calHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  calArrowBtn: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  calMonthTitle: {
    fontSize: 15,
    fontWeight: "600",
  },
  calWeekRow: {
    flexDirection: "row",
    marginBottom: 4,
  },
  calWeekText: {
    flex: 1,
    textAlign: "center",
    fontSize: 11.5,
    fontWeight: "500",
  },
  calDaysGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  calDayCell: {
    width: "14.285%",
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  calDayNum: {
    fontSize: 14,
    fontVariant: ["tabular-nums"],
  },
  calDayDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 4,
  },
  folderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 16,
    minHeight: 46,
  },
  folderRowLabel: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: "500",
  },
  folderRowCount: {
    fontSize: 13,
    fontFamily: MONO_FONT,
    fontVariant: ["tabular-nums"],
  },
  folderHairline: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 48,
  },
  settingsCard: {
    borderRadius: 14,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 8,
  },
  settingsRowTitle: {
    fontSize: 15,
    fontWeight: "600",
  },
  settingsSub: {
    fontSize: 14,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  settingsInput: {
    height: 42,
    borderRadius: 10,
    paddingHorizontal: 16,
    fontSize: 15,
  },
  inlineBtnsRow: {
    flexDirection: "row",
    gap: 8,
  },
  primarySmallBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  primarySmallBtnText: {
    fontSize: 14,
    fontWeight: "600",
  },
  secondarySmallBtn: {
    paddingHorizontal: 16,
    height: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  secondarySmallBtnText: {
    fontSize: 14,
    fontWeight: "500",
  },
  paletteRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  swatchRow: {
    flexDirection: "row",
    gap: 8,
  },
  paletteChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 32,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  swatchDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  paletteChipText: {
    fontSize: 13,
    fontWeight: "500",
  },
  subFieldLabel: {
    fontSize: 12.5,
    fontWeight: "500",
    marginTop: 4,
  },
  intensityRow: {
    flexDirection: "row",
    gap: 8,
  },
  intensityBtn: {
    flex: 1,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  intensityText: {
    fontSize: 12,
    fontWeight: "600",
    fontFamily: MONO_FONT,
  },
  floatingDockContainer: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  floatingTabPill: {
    flex: 1,
    height: 58,
  },
  floatingTabRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 4,
    gap: 4,
  },
  glassTabItem: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  glassTabLabel: {
    fontSize: 10.5,
  },
  glassComposeCircle: {
    width: 56,
    height: 56,
  },
  glassComposeInner: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  batchBarRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },
  batchActionBtn: {
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 16,
  },
  batchActionText: {
    fontSize: 11,
    fontWeight: "600",
  },
  sheetPad: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 16,
  },
  quickFolderChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
});
