-- SQLite + sqlite-vec 本地加密数据库建表脚本
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS meetings (
    id              TEXT PRIMARY KEY,
    title           TEXT NOT NULL,
    our_baseline    TEXT DEFAULT '',
    our_pitch       TEXT DEFAULT '',
    started_at      INTEGER NOT NULL,
    ended_at        INTEGER,
    summary_freq_s  INTEGER DEFAULT 180
);

CREATE TABLE IF NOT EXISTS xfile_profiles (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    role            TEXT DEFAULT '',
    org             TEXT DEFAULT '',
    relation        TEXT DEFAULT '客户方',
    color           TEXT DEFAULT '#3b82f6',
    personality_json TEXT DEFAULT '[]',
    preferences     TEXT DEFAULT '',
    viewpoints_json TEXT DEFAULT '[]',
    projects_json   TEXT DEFAULT '[]',
    manual_notes    TEXT DEFAULT '',
    sample_count    INTEGER DEFAULT 0,
    updated_at      INTEGER NOT NULL
);

-- 声纹质心向量表（192 维 L2 归一化浮点向量，适配 CAM++ / WeSpeaker）
CREATE TABLE IF NOT EXISTS voiceprint_embeddings (
    profile_id      TEXT PRIMARY KEY REFERENCES xfile_profiles(id) ON DELETE CASCADE,
    dim             INTEGER NOT NULL DEFAULT 192,
    vector_blob     BLOB NOT NULL,
    updated_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS transcript_segments (
    id              TEXT PRIMARY KEY,
    meeting_id      TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    track           TEXT NOT NULL CHECK (track IN ('microphone', 'system_loopback')),
    speaker_id      TEXT REFERENCES xfile_profiles(id) ON DELETE SET NULL,
    speaker_label   TEXT NOT NULL,
    confidence      INTEGER DEFAULT 0,
    text            TEXT NOT NULL,
    is_flaw         INTEGER DEFAULT 0,
    timestamp_ms    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS mindmap_nodes (
    id              TEXT PRIMARY KEY,
    meeting_id      TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    branch_type     TEXT NOT NULL CHECK (branch_type IN ('topic', 'gist', 'todo')),
    text            TEXT NOT NULL,
    is_locked       INTEGER DEFAULT 0,
    updated_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tactical_snapshots (
    id              TEXT PRIMARY KEY,
    meeting_id      TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    created_at      INTEGER NOT NULL,
    our_tactics_json TEXT NOT NULL,
    loopholes_json  TEXT NOT NULL,
    cube_coords_json TEXT NOT NULL
);
