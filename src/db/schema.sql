PRAGMA foreign_keys = ON;

-- ============================================================
-- KANJI BASE
-- ============================================================

CREATE TABLE IF NOT EXISTS kanjis (
	id INTEGER PRIMARY KEY AUTOINCREMENT,

	kanji TEXT NOT NULL UNIQUE,
	unicode TEXT NOT NULL UNIQUE,

	meanings_json TEXT NOT NULL DEFAULT '[]',

	on_readings_json TEXT NOT NULL DEFAULT '[]',
	kun_readings_json TEXT NOT NULL DEFAULT '[]',
	nanori_json TEXT NOT NULL DEFAULT '[]',

	stroke_count INTEGER,
	frequency_rank INTEGER,
	grade INTEGER,
	jlpt_old_level INTEGER,

	radicals_json TEXT NOT NULL DEFAULT '[]',

	is_active INTEGER NOT NULL DEFAULT 1 CHECK (
		is_active IN (0, 1)
	),

	created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_kanjis_kanji
ON kanjis(kanji);

CREATE UNIQUE INDEX IF NOT EXISTS idx_kanjis_unicode
ON kanjis(unicode);

CREATE INDEX IF NOT EXISTS idx_kanjis_frequency_rank
ON kanjis(frequency_rank);

CREATE INDEX IF NOT EXISTS idx_kanjis_grade
ON kanjis(grade);

CREATE INDEX IF NOT EXISTS idx_kanjis_jlpt_old_level
ON kanjis(jlpt_old_level);

CREATE INDEX IF NOT EXISTS idx_kanjis_is_active
ON kanjis(is_active);


-- ============================================================
-- WORD BASE
-- ============================================================

CREATE TABLE IF NOT EXISTS words (
	id INTEGER PRIMARY KEY AUTOINCREMENT,

	dictionary_id TEXT NOT NULL,

	writing TEXT,
	reading TEXT NOT NULL,

	furigana_json TEXT,
	meanings_json TEXT NOT NULL DEFAULT '[]',
	part_of_speech_json TEXT NOT NULL DEFAULT '[]',

	kanji_tags_json TEXT NOT NULL DEFAULT '[]',
	kana_tags_json TEXT NOT NULL DEFAULT '[]',

	kanji_common INTEGER NOT NULL DEFAULT 0,
	reading_common INTEGER NOT NULL DEFAULT 0,

	score_base INTEGER NOT NULL DEFAULT 0,

	is_active INTEGER NOT NULL DEFAULT 1 CHECK (
		is_active IN (0, 1)
	),

	created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_words_dictionary_id
ON words(dictionary_id);

CREATE INDEX IF NOT EXISTS idx_words_writing
ON words(writing);

CREATE INDEX IF NOT EXISTS idx_words_reading
ON words(reading);

CREATE INDEX IF NOT EXISTS idx_words_common_score
ON words(kanji_common, reading_common, score_base);

CREATE INDEX IF NOT EXISTS idx_words_score_base
ON words(score_base);

CREATE INDEX IF NOT EXISTS idx_words_is_active
ON words(is_active);

CREATE INDEX IF NOT EXISTS idx_words_furigana_lookup
ON words(writing, reading)
WHERE is_active = 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_words_unique_with_writing
ON words(dictionary_id, writing, reading)
WHERE writing IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_words_unique_kana_only
ON words(dictionary_id, reading)
WHERE writing IS NULL;


-- ============================================================
-- WORD <-> KANJI LINKS
-- ============================================================

CREATE TABLE IF NOT EXISTS words_kanji (
	id INTEGER PRIMARY KEY AUTOINCREMENT,

	word_id INTEGER NOT NULL,
	kanji_id INTEGER NOT NULL,
	kanji TEXT NOT NULL,

	FOREIGN KEY (word_id) REFERENCES words(id),
	FOREIGN KEY (kanji_id) REFERENCES kanjis(id)
);

CREATE INDEX IF NOT EXISTS idx_words_kanji_word_id
ON words_kanji(word_id);

CREATE INDEX IF NOT EXISTS idx_words_kanji_kanji_id
ON words_kanji(kanji_id);

CREATE INDEX IF NOT EXISTS idx_words_kanji_kanji
ON words_kanji(kanji);

CREATE UNIQUE INDEX IF NOT EXISTS idx_words_kanji_unique_pair
ON words_kanji(word_id, kanji_id);


-- ============================================================
-- STUDY SESSIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS study_sessions (
	id INTEGER PRIMARY KEY AUTOINCREMENT,

	started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
	ended_at TEXT,

	status TEXT NOT NULL DEFAULT 'active' CHECK (
		status IN ('active', 'completed', 'abandoned')
	),

	created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
	updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_study_sessions_status
ON study_sessions(status);

CREATE INDEX IF NOT EXISTS idx_study_sessions_started_at
ON study_sessions(started_at);

CREATE INDEX IF NOT EXISTS idx_study_sessions_ended_at
ON study_sessions(ended_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_study_sessions_single_active
ON study_sessions(status)
WHERE status = 'active';


-- ============================================================
-- USER KANJI HISTORY
-- ============================================================

CREATE TABLE IF NOT EXISTS user_kanji (
	id INTEGER PRIMARY KEY AUTOINCREMENT,

	session_id INTEGER NOT NULL,
	kanji_id INTEGER NOT NULL,

	position INTEGER NOT NULL,

	rating TEXT CHECK (
		rating IN ('excellent', 'good', 'bad', 'terrible')
	),

	seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

	FOREIGN KEY (session_id) REFERENCES study_sessions(id),
	FOREIGN KEY (kanji_id) REFERENCES kanjis(id)
);

CREATE INDEX IF NOT EXISTS idx_user_kanji_session_id
ON user_kanji(session_id);

CREATE INDEX IF NOT EXISTS idx_user_kanji_kanji_id
ON user_kanji(kanji_id);

CREATE INDEX IF NOT EXISTS idx_user_kanji_rating
ON user_kanji(rating);

CREATE INDEX IF NOT EXISTS idx_user_kanji_seen_at
ON user_kanji(seen_at);


-- ============================================================
-- USER WORD HISTORY
-- ============================================================

CREATE TABLE IF NOT EXISTS user_words (
	id INTEGER PRIMARY KEY AUTOINCREMENT,

	session_id INTEGER NOT NULL,

	word_id INTEGER NOT NULL,
	dictionary_id TEXT NOT NULL,
	kanji_id INTEGER NOT NULL,

	seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

	FOREIGN KEY (session_id) REFERENCES study_sessions(id),
	FOREIGN KEY (word_id) REFERENCES words(id),
	FOREIGN KEY (kanji_id) REFERENCES kanjis(id)
);

CREATE INDEX IF NOT EXISTS idx_user_words_session_id
ON user_words(session_id);

CREATE INDEX IF NOT EXISTS idx_user_words_word_id
ON user_words(word_id);

CREATE INDEX IF NOT EXISTS idx_user_words_dictionary_id
ON user_words(dictionary_id);

CREATE INDEX IF NOT EXISTS idx_user_words_kanji_id
ON user_words(kanji_id);

CREATE INDEX IF NOT EXISTS idx_user_words_seen_at
ON user_words(seen_at);


-- ============================================================
-- USER KANJI STATS
-- ============================================================

CREATE TABLE IF NOT EXISTS user_kanji_stats (
	id INTEGER PRIMARY KEY AUTOINCREMENT,

	kanji_id INTEGER NOT NULL UNIQUE,

	seen_count INTEGER NOT NULL DEFAULT 0 CHECK (seen_count >= 0),
	cooldown_ends_at TEXT,

	created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
	updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

	FOREIGN KEY (kanji_id) REFERENCES kanjis(id)
);

CREATE INDEX IF NOT EXISTS idx_user_kanji_stats_kanji_id
ON user_kanji_stats(kanji_id);

CREATE INDEX IF NOT EXISTS idx_user_kanji_stats_seen_count
ON user_kanji_stats(seen_count);

CREATE INDEX IF NOT EXISTS idx_user_kanji_stats_cooldown_ends_at
ON user_kanji_stats(cooldown_ends_at);


-- ============================================================
-- USER WORD STATS
-- ============================================================

CREATE TABLE IF NOT EXISTS user_word_stats (
	id INTEGER PRIMARY KEY AUTOINCREMENT,

	word_id INTEGER NOT NULL,
	dictionary_id TEXT NOT NULL,

	seen_count INTEGER NOT NULL DEFAULT 0 CHECK (seen_count >= 0),
	cooldown_ends_at TEXT,

	created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
	updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

	FOREIGN KEY (word_id) REFERENCES words(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_word_stats_word_id_dictionary_id
ON user_word_stats(word_id, dictionary_id);

CREATE INDEX IF NOT EXISTS idx_user_word_stats_word_id
ON user_word_stats(word_id);

CREATE INDEX IF NOT EXISTS idx_user_word_stats_dictionary_id
ON user_word_stats(dictionary_id);

CREATE INDEX IF NOT EXISTS idx_user_word_stats_seen_count
ON user_word_stats(seen_count);

CREATE INDEX IF NOT EXISTS idx_user_word_stats_cooldown_ends_at
ON user_word_stats(cooldown_ends_at);


-- ============================================================
-- APPLICATION CONFIG
-- ============================================================

CREATE TABLE IF NOT EXISTS config (
	id INTEGER PRIMARY KEY AUTOINCREMENT,

	kanjis INTEGER NOT NULL,
	words INTEGER NOT NULL,

	active INTEGER NOT NULL DEFAULT 1
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_active_unique
ON config(active)
WHERE active = 1;


-- ============================================================
-- DICTIONARY UPDATE STATE
-- ============================================================

CREATE TABLE IF NOT EXISTS dictionary_update_state (
	id INTEGER PRIMARY KEY CHECK (id = 1),

	last_success_at TEXT,
	last_attempt_at TEXT,
	last_error TEXT
);

INSERT OR IGNORE INTO dictionary_update_state (id)
VALUES (1);
