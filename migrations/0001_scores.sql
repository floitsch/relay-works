-- Copyright (C) 2026 Florian Loitsch.

CREATE TABLE IF NOT EXISTS scores (
  puzzle_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  parts INTEGER NOT NULL,
  steps INTEGER NOT NULL,
  elapsed_ms INTEGER,
  submitted_at INTEGER NOT NULL,
  PRIMARY KEY (puzzle_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_scores_daily
  ON scores (puzzle_id, parts ASC, elapsed_ms ASC, submitted_at ASC);

CREATE INDEX IF NOT EXISTS idx_scores_puzzle
  ON scores (puzzle_id, parts ASC, steps ASC, submitted_at ASC);
