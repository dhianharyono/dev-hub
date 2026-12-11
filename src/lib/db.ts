import "server-only";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = process.env.DEVHUB_DB_PATH || path.join(DATA_DIR, "devhub.db");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS task_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at  TEXT NOT NULL,
  kind        TEXT NOT NULL,          -- 'userstory' | 'task'
  subject     TEXT NOT NULL,
  taiga_id    INTEGER,
  taiga_ref   INTEGER,
  url         TEXT,
  raw_input   TEXT
);

CREATE TABLE IF NOT EXISTS gl_projects (
  id         INTEGER PRIMARY KEY,
  path       TEXT NOT NULL,
  web_url    TEXT,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS gl_commits (
  sha            TEXT PRIMARY KEY,
  project_id     INTEGER NOT NULL,
  authored_at    TEXT NOT NULL,
  title          TEXT NOT NULL,
  author_name    TEXT,
  author_email   TEXT,
  additions      INTEGER NOT NULL DEFAULT 0,
  deletions      INTEGER NOT NULL DEFAULT 0,
  adj_additions  INTEGER NOT NULL DEFAULT 0,   -- after excluding generated/lock/vendor files
  adj_deletions  INTEGER NOT NULL DEFAULT 0,
  is_merge       INTEGER NOT NULL DEFAULT 0,
  is_fix         INTEGER NOT NULL DEFAULT 0,
  web_url        TEXT
);
CREATE INDEX IF NOT EXISTS idx_commits_date ON gl_commits(authored_at);

CREATE TABLE IF NOT EXISTS gl_mrs (
  id          INTEGER NOT NULL,
  role        TEXT NOT NULL,               -- 'author' | 'reviewer'
  iid         INTEGER NOT NULL,
  project_id  INTEGER NOT NULL,
  title       TEXT NOT NULL,
  state       TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  merged_at   TEXT,
  web_url     TEXT,
  author      TEXT,
  source_branch TEXT,
  target_branch TEXT,
  PRIMARY KEY (id, role)
);

CREATE TABLE IF NOT EXISTS gl_events (
  id           INTEGER PRIMARY KEY,
  created_at   TEXT NOT NULL,
  action       TEXT NOT NULL,
  target_type  TEXT,
  project_id   INTEGER,
  noteable_type TEXT,
  ref          TEXT,
  commit_count INTEGER
);
CREATE INDEX IF NOT EXISTS idx_events_date ON gl_events(created_at);

CREATE TABLE IF NOT EXISTS gl_pipelines (
  id          INTEGER PRIMARY KEY,
  project_id  INTEGER NOT NULL,
  status      TEXT NOT NULL,
  ref         TEXT,
  created_at  TEXT NOT NULL,
  web_url     TEXT
);
CREATE INDEX IF NOT EXISTS idx_pipelines_date ON gl_pipelines(created_at);

CREATE TABLE IF NOT EXISTS gl_commit_diffs (
  sha        TEXT PRIMARY KEY,
  files_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS gl_commit_files (
  sha        TEXT NOT NULL,
  project_id INTEGER NOT NULL,
  path       TEXT NOT NULL,
  added      INTEGER NOT NULL DEFAULT 0,
  deleted    INTEGER NOT NULL DEFAULT 0,
  added_hashes   TEXT,
  deleted_hashes TEXT,
  issues_json    TEXT,               -- hasil pemindai statis per file
  issue_masks    TEXT,               -- bitmask isu per baris, sejajar issue_added
  issue_added    TEXT,               -- sidik jari tiap baris tambahan (indentasi ikut)
  issue_deleted  TEXT,               -- sidik jari tiap baris yang dihapus
  PRIMARY KEY (sha, path)
);
CREATE INDEX IF NOT EXISTS idx_commit_files_path ON gl_commit_files(path);

CREATE TABLE IF NOT EXISTS gl_commit_reach (
  sha   TEXT NOT NULL,
  stage TEXT NOT NULL,               -- 'develop' | 'release' | 'master'
  PRIMARY KEY (sha, stage)
);

CREATE TABLE IF NOT EXISTS gl_commit_reviews (
  sha         TEXT PRIMARY KEY,
  status      TEXT NOT NULL,          -- 'reviewed' | 'failed' | 'skipped'
  score       INTEGER,
  summary     TEXT,
  notes_json  TEXT,
  model       TEXT,
  error       TEXT,
  reviewed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_commit_reviews_status ON gl_commit_reviews(status);

CREATE TABLE IF NOT EXISTS release_deployment_form (
  note_ref   INTEGER PRIMARY KEY,          -- ref user story release note di Taiga
  status     TEXT NOT NULL,                -- 'terisi' | 'selesai'
  filled     INTEGER NOT NULL DEFAULT 0,   -- field yang berhasil diisi autofill
  total      INTEGER NOT NULL DEFAULT 0,   -- field yang dikenali di form
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

const globalForDb = globalThis as unknown as { __devhubDb?: DatabaseSync };

export function db(): DatabaseSync {
  if (!globalForDb.__devhubDb) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const d = new DatabaseSync(DB_PATH);
    d.exec("PRAGMA journal_mode = WAL;");
    d.exec("PRAGMA busy_timeout = 5000;");
    d.exec(SCHEMA);
    try {
      d.exec("CREATE TABLE IF NOT EXISTS gl_commit_diffs (sha TEXT PRIMARY KEY, files_json TEXT NOT NULL);");
    } catch {}
    try {
      d.exec("ALTER TABLE gl_commit_diffs ADD COLUMN added_json TEXT;");
    } catch {}
    try {
      d.exec("ALTER TABLE gl_commit_files ADD COLUMN issues_json TEXT;");
    } catch {}
    try {
      d.exec("ALTER TABLE gl_commit_files ADD COLUMN issue_masks TEXT;");
    } catch {}
    try {
      d.exec("ALTER TABLE gl_commit_files ADD COLUMN issue_added TEXT;");
    } catch {}
    try {
      d.exec("ALTER TABLE gl_commit_files ADD COLUMN issue_deleted TEXT;");
    } catch {}
    try {
      d.exec("ALTER TABLE gl_commits ADD COLUMN author_name TEXT;");
    } catch {}
    try {
      d.exec("ALTER TABLE gl_commits ADD COLUMN author_email TEXT;");
    } catch {}
    try {
      d.exec("CREATE INDEX IF NOT EXISTS idx_commits_author ON gl_commits(author_email, author_name);");
    } catch {}
    try {
      d.exec("ALTER TABLE gl_mrs ADD COLUMN source_branch TEXT;");
    } catch {}
    try {
      d.exec("ALTER TABLE gl_mrs ADD COLUMN target_branch TEXT;");
    } catch {}
    try {
      d.exec("ALTER TABLE gl_events ADD COLUMN ref TEXT;");
    } catch {}
    try {
      d.exec("ALTER TABLE gl_events ADD COLUMN commit_count INTEGER;");
    } catch {}
    try {
      d.exec("ALTER TABLE gl_events ADD COLUMN target_iid INTEGER;");
    } catch {}
    try {
      d.exec("ALTER TABLE gl_events ADD COLUMN note_type TEXT;");
    } catch {}
    globalForDb.__devhubDb = d;
  }
  return globalForDb.__devhubDb;
}
