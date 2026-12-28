-- Copyright (C) 2026 Florian Loitsch.

CREATE TABLE IF NOT EXISTS daily_puzzles (
  puzzle_id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  tier TEXT NOT NULL,
  spec_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (date, tier)
);

CREATE INDEX IF NOT EXISTS idx_daily_puzzles_date_tier
  ON daily_puzzles (date, tier);
