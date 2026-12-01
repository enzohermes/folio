//! Decides what a delta sync has to do, without touching disk or network.
//! `planSync` in `ui/pwa_bridge.js` is the same logic for the web app: change both together.

use crate::storage::{LocalSyncManifest, SyncNoteRecord};
use chrono::DateTime;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

/// What the user chose to synchronise.
#[derive(Debug, Clone)]
pub struct SyncOptions {
    pub send: bool,
    pub receive: bool,
    /// Folders left out, by exact path ("" is the root).
    pub excluded_folders: BTreeSet<String>,
}

impl Default for SyncOptions {
    fn default() -> Self {
        Self {
            send: true,
            receive: true,
            excluded_folders: BTreeSet::new(),
        }
    }
}

impl SyncOptions {
    fn includes(&self, folder: &str) -> bool {
        !self.excluded_folders.contains(folder)
    }
}

/// A row from the server; `deleted_at` marks a permanent deletion.
#[derive(Debug, Clone)]
pub struct RemoteChange {
    pub record: SyncNoteRecord,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ChangeKind {
    New,
    Changed,
    Deleted,
    Conflict,
}

#[derive(Debug, Clone)]
pub enum Op {
    /// Write the server version, first keeping the local text as a copy if given.
    Download {
        remote: SyncNoteRecord,
        keep_local: Option<SyncNoteRecord>,
    },
    /// The local version wins; the server text is saved as a copy.
    SaveRemoteCopy { remote: SyncNoteRecord },
    DeleteLocal { id: String, version: String },
    Upload { local: SyncNoteRecord },
    UploadDeletion { id: String, deleted_at: String },
}

#[derive(Debug, Clone)]
pub struct PlanItem {
    pub kind: ChangeKind,
    pub op: Op,
}

#[derive(Debug, Default)]
pub struct Plan {
    /// Downloads and local deletions, in server order.
    pub incoming: Vec<PlanItem>,
    pub outgoing: Vec<PlanItem>,
    /// Versions both sides already agree on.
    pub acknowledged: BTreeMap<String, String>,
    /// Local deletions overruled by a newer server version.
    pub dropped_tombstones: BTreeSet<String>,
    pub cursor: Option<String>,
}

fn micros(timestamp: &str) -> Option<i64> {
    DateTime::parse_from_rfc3339(timestamp)
        .ok()
        .map(|t| t.timestamp_micros())
}

/// The server rounds to microseconds and rewrites the offset, so text is not enough.
pub fn same_instant(a: &str, b: &str) -> bool {
    match (micros(a), micros(b)) {
        (Some(x), Some(y)) => (x - y).abs() <= 1,
        _ => a == b,
    }
}

fn newer(a: &str, b: &str) -> bool {
    if same_instant(a, b) {
        return false;
    }
    match (micros(a), micros(b)) {
        (Some(x), Some(y)) => x > y,
        _ => a > b,
    }
}

pub fn records_equivalent(a: &SyncNoteRecord, b: &SyncNoteRecord) -> bool {
    a.title == b.title
        && a.folder == b.folder
        && a.raw_body == b.raw_body
        && a.pinned == b.pinned
        && a.favorite == b.favorite
        && a.locked == b.locked
        && a.trashed == b.trashed
}

/// `remote` must be ordered by `updated_at`, oldest first.
pub fn plan_sync(
    local: &BTreeMap<String, SyncNoteRecord>,
    remote: &[RemoteChange],
    manifest: &LocalSyncManifest,
    options: &SyncOptions,
) -> Plan {
    let mut plan = Plan {
        cursor: manifest.last_cursor.clone(),
        ..Plan::default()
    };
    // Notes with a server change left unapplied: sending them would overwrite it
    let mut held: BTreeSet<String> = BTreeSet::new();
    // Notes replaced or removed by an incoming change
    let mut replaced: BTreeSet<String> = BTreeSet::new();

    for change in remote {
        let r = &change.record;
        let id = r.id.clone();
        let version = r.updated_at.clone();
        let base = manifest.synced_versions.get(&id);
        let remote_changed = base.is_none_or(|b| !same_instant(b, &version));
        let mine = local.get(&id);
        let mut applied = true;

        if let Some(deleted_at) = &change.deleted_at {
            match mine {
                Some(l) if !newer(&l.updated_at, deleted_at) => {
                    if options.receive && options.includes(&l.folder) {
                        plan.incoming.push(PlanItem {
                            kind: ChangeKind::Deleted,
                            op: Op::DeleteLocal {
                                id: id.clone(),
                                version: version.clone(),
                            },
                        });
                        replaced.insert(id.clone());
                    } else {
                        applied = false;
                    }
                }
                // Already gone here, or edited after the deletion (it gets sent back)
                _ => {
                    plan.acknowledged.insert(id.clone(), version.clone());
                    plan.dropped_tombstones.insert(id.clone());
                }
            }
        } else if manifest
            .tombstones
            .get(&id)
            .is_some_and(|deleted| newer(deleted, &version))
        {
            // Deleted here after this version: the deletion is sent below
        } else if let Some(l) = mine {
            let local_changed = base.is_none_or(|b| !same_instant(b, &l.updated_at));
            if records_equivalent(l, r) {
                plan.acknowledged.insert(id.clone(), version.clone());
            } else if remote_changed {
                let allowed = options.receive
                    && options.includes(&r.folder)
                    && options.includes(&l.folder);
                let text_differs = l.raw_body != r.raw_body;
                if !allowed {
                    applied = false;
                } else if !local_changed || !newer(&l.updated_at, &version) {
                    let conflict = local_changed && text_differs;
                    plan.incoming.push(PlanItem {
                        kind: if conflict {
                            ChangeKind::Conflict
                        } else {
                            ChangeKind::Changed
                        },
                        op: Op::Download {
                            remote: r.clone(),
                            keep_local: conflict.then(|| l.clone()),
                        },
                    });
                    replaced.insert(id.clone());
                } else {
                    if text_differs {
                        plan.incoming.push(PlanItem {
                            kind: ChangeKind::Conflict,
                            op: Op::SaveRemoteCopy { remote: r.clone() },
                        });
                    }
                    // Seen: the newer local version can now be sent
                    plan.acknowledged.insert(id.clone(), version.clone());
                }
            }
        } else if options.receive && options.includes(&r.folder) {
            plan.incoming.push(PlanItem {
                kind: ChangeKind::New,
                op: Op::Download {
                    remote: r.clone(),
                    keep_local: None,
                },
            });
            plan.dropped_tombstones.insert(id.clone());
            replaced.insert(id.clone());
        } else {
            applied = false;
        }

        if !applied {
            held.insert(id);
        }
        // The cursor never passes a change that was not applied, so it comes back later
        if held.is_empty() && plan.cursor.as_ref().is_none_or(|c| newer(&version, c)) {
            plan.cursor = Some(version);
        }
    }

    if !options.send {
        return plan;
    }

    for (id, note) in local {
        // Calendar copies stay local, otherwise every device would duplicate them
        if note.calendar_backup_of.is_some() || held.contains(id) || replaced.contains(id) {
            continue;
        }
        let base = plan
            .acknowledged
            .get(id)
            .or_else(|| manifest.synced_versions.get(id));
        if base.is_some_and(|b| same_instant(b, &note.updated_at))
            || !options.includes(&note.folder)
        {
            continue;
        }
        plan.outgoing.push(PlanItem {
            kind: if base.is_some() {
                ChangeKind::Changed
            } else {
                ChangeKind::New
            },
            op: Op::Upload {
                local: note.clone(),
            },
        });
    }

    for (id, deleted_at) in &manifest.tombstones {
        if local.contains_key(id) || held.contains(id) || plan.dropped_tombstones.contains(id) {
            continue;
        }
        plan.outgoing.push(PlanItem {
            kind: ChangeKind::Deleted,
            op: Op::UploadDeletion {
                id: id.clone(),
                deleted_at: deleted_at.clone(),
            },
        });
    }

    plan
}

#[cfg(test)]
mod tests {
    use super::*;

    const T1: &str = "2026-01-01T10:00:00+00:00";
    const T2: &str = "2026-01-02T10:00:00+00:00";
    const T3: &str = "2026-01-03T10:00:00+00:00";

    fn note(id: &str, folder: &str, body: &str, updated_at: &str) -> SyncNoteRecord {
        SyncNoteRecord {
            id: id.to_string(),
            title: id.to_string(),
            folder: folder.to_string(),
            color: String::new(),
            icon: String::new(),
            created_at: T1.to_string(),
            updated_at: updated_at.to_string(),
            pinned: false,
            favorite: false,
            locked: false,
            trashed: false,
            trashed_at: None,
            raw_body: body.to_string(),
            calendar_date: None,
            calendar_backup_of: None,
        }
    }

    fn change(record: SyncNoteRecord) -> RemoteChange {
        RemoteChange {
            record,
            deleted_at: None,
        }
    }

    fn map(notes: Vec<SyncNoteRecord>) -> BTreeMap<String, SyncNoteRecord> {
        notes.into_iter().map(|n| (n.id.clone(), n)).collect()
    }

    #[test]
    fn same_instant_ignores_offset_spelling_and_rounding() {
        assert!(same_instant(
            "2026-01-01T10:00:00.123456789Z",
            "2026-01-01T10:00:00.123457+00:00"
        ));
        assert!(!same_instant(T1, T2));
    }

    #[test]
    fn excluded_folders_are_neither_sent_nor_skipped_by_the_cursor() {
        let local = map(vec![note("mine", "Work", "a", T1)]);
        let remote = [
            change(note("theirs", "Work", "b", T2)),
            change(note("other", "", "c", T3)),
        ];
        let options = SyncOptions {
            excluded_folders: ["Work".to_string()].into(),
            ..SyncOptions::default()
        };
        let plan = plan_sync(&local, &remote, &LocalSyncManifest::default(), &options);
        assert_eq!(plan.incoming.len(), 1);
        assert!(plan.outgoing.is_empty());
        assert_eq!(plan.cursor, None);
    }

    #[test]
    fn send_only_never_overwrites_an_unseen_server_change() {
        let local = map(vec![note("n", "", "local edit", T3)]);
        let mut manifest = LocalSyncManifest::default();
        manifest
            .synced_versions
            .insert("n".to_string(), T1.to_string());
        let remote = [change(note("n", "", "server edit", T2))];
        let options = SyncOptions {
            receive: false,
            ..SyncOptions::default()
        };
        let plan = plan_sync(&local, &remote, &manifest, &options);
        assert!(plan.incoming.is_empty());
        assert!(plan.outgoing.is_empty());
        assert_eq!(plan.cursor, None);
    }

    #[test]
    fn conflict_with_newer_local_text_saves_a_copy_and_sends() {
        let local = map(vec![note("n", "", "local edit", T3)]);
        let remote = [change(note("n", "", "server edit", T2))];
        let plan = plan_sync(
            &local,
            &remote,
            &LocalSyncManifest::default(),
            &SyncOptions::default(),
        );
        assert!(matches!(plan.incoming[0].op, Op::SaveRemoteCopy { .. }));
        assert!(matches!(plan.outgoing[0].op, Op::Upload { .. }));
    }

    #[test]
    fn server_deletion_removes_an_older_local_note() {
        let local = map(vec![note("n", "", "a", T1)]);
        let remote = [RemoteChange {
            record: note("n", "", "", T2),
            deleted_at: Some(T2.to_string()),
        }];
        let plan = plan_sync(
            &local,
            &remote,
            &LocalSyncManifest::default(),
            &SyncOptions::default(),
        );
        assert_eq!(plan.incoming[0].kind, ChangeKind::Deleted);
        assert!(plan.outgoing.is_empty());
        assert_eq!(plan.cursor.as_deref(), Some(T2));
    }
}
