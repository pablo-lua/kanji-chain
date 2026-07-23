import { Router } from "express";
import path from "path";
import { fileURLToPath } from "url";
import connectDatabase from "../db/db.js";

const router = Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// routes/ fica ao lado de pages/, então subimos um nível e entramos em pages/
const kanjiPagePath = path.join(__dirname, "../pages/kanji.html");
const db = connectDatabase();

router.get("/", (req, res) => {
	res.sendFile(kanjiPagePath);
});

const DEFAULT_STUDY_CONFIG = Object.freeze({
	kanjis: 5,
	words: 6,
});

const STUDY_CONFIG_LIMITS = Object.freeze({
	kanjis: { min: 1, max: 10 },
	words: { min: 1, max: 12 },
});

const COOLDOWN_DAYS = [1, 2, 5, 7, 14, 30, 60, 90, 180];

function getActiveStudyConfig() {
	const activeConfig = db.prepare(`
		SELECT
			kanjis,
			words
		FROM
			config
		WHERE
			active = 1
		ORDER BY
			id DESC
		LIMIT 1
	`).get();

	if (!activeConfig) {
		db.prepare(`
			INSERT INTO config (kanjis, words, active)
			VALUES (@kanjis, @words, 1)
		`).run(DEFAULT_STUDY_CONFIG);

		return { ...DEFAULT_STUDY_CONFIG };
	}

	return {
		kanjis: Number(activeConfig.kanjis),
		words: Number(activeConfig.words),
	};
}

function serializeStudyConfig(studyConfig) {
	return {
		kanjis: studyConfig.kanjis,
		words: studyConfig.words,
		expectedWords: studyConfig.kanjis * studyConfig.words,
	};
}

router.get('/config', (req, res) => {
	const studyConfig = getActiveStudyConfig();

	res.send({
		error: false,
		config: serializeStudyConfig(studyConfig),
		limits: STUDY_CONFIG_LIMITS,
	});
});

router.post('/config', (req, res) => {
	const kanjis = Number(req.body.kanjis);
	const words = Number(req.body.words);

	if (
		!Number.isInteger(kanjis) ||
		kanjis < STUDY_CONFIG_LIMITS.kanjis.min ||
		kanjis > STUDY_CONFIG_LIMITS.kanjis.max
	) {
		res.status(400).send({
			error: true,
			msg: `A quantidade de kanjis deve ficar entre ${STUDY_CONFIG_LIMITS.kanjis.min} e ${STUDY_CONFIG_LIMITS.kanjis.max}.`,
		});

		return;
	}

	if (
		!Number.isInteger(words) ||
		words < STUDY_CONFIG_LIMITS.words.min ||
		words > STUDY_CONFIG_LIMITS.words.max
	) {
		res.status(400).send({
			error: true,
			msg: `A quantidade de palavras deve ficar entre ${STUDY_CONFIG_LIMITS.words.min} e ${STUDY_CONFIG_LIMITS.words.max}.`,
		});

		return;
	}

	const saveConfig = db.transaction(() => {
		db.prepare(`
			UPDATE config
			SET active = 0
			WHERE active = 1
		`).run();

		db.prepare(`
			INSERT INTO config (kanjis, words, active)
			VALUES (@kanjis, @words, 1)
		`).run({ kanjis, words });
	});

	saveConfig();

	const studyConfig = getActiveStudyConfig();

	res.send({
		error: false,
		config: serializeStudyConfig(studyConfig),
	});
});

// This route is responsible for returning all the kanjis used in a session, as well as creating it if not exists.
router.post('/chain', async (req, res) => {
	const studyConfig = getActiveStudyConfig();
	let kanji = req.body.kanji;
	if (!kanji) {
		let session = db.prepare(`
			SELECT
				id
			FROM
				study_sessions
			WHERE
				status = 'active'
		`).get();
		if (session) {
			let kanjis = getChainFromSession(session.id);

			res.send({
				error: false,
				kanjis,
				session: session.id,
				config: serializeStudyConfig(studyConfig),
			});
			return;
		}

		kanji = db.prepare(`
			WITH score_kanji_resumo AS (
				SELECT
					COALESCE(uk.seen_count, 0) * 10 +
					CASE
						WHEN uk.cooldown_ends_at > CURRENT_TIMESTAMP
						THEN MAX(1, COALESCE(uk.seen_count, 0)) * 300
						ELSE 0
					END +
					COALESCE(k.frequency_rank, 5000) AS score,
					k.id AS kanji_id
				FROM
					kanjis k
				LEFT JOIN
					user_kanji_stats uk
				ON
					k.id = uk.kanji_id
				WHERE
					k.is_active = 1
			)
			SELECT
				k.kanji
			FROM
				kanjis k
			INNER JOIN
				score_kanji_resumo sk
			ON
				sk.kanji_id = k.id
			ORDER BY
				sk.score ASC
			LIMIT 1
		`).get().kanji;
	} else if (typeof kanji !== 'string') {
		res.status(400).send({ error: true, msg: 'kanji deve ser um texto válido'});
		return;
	}

	let kanjis = getChain(kanji, studyConfig);
	let response = {
		error: false,
		kanjis,
		config: serializeStudyConfig(studyConfig),
	};

	if (!req.body.kanji) {
		let session = insertSessionFromChain(kanjis);
		response.session = session;
	}

	res.send(response);
});

router.post('/active', async (req, res) => {
	const activeSession = db.prepare(`
		SELECT
			id
		FROM
			study_sessions
		WHERE
			status = 'active'
		LIMIT 1
	`).get();

	const completedToday = db.prepare(`
		SELECT
			1
		FROM
			study_sessions
		WHERE
			status = 'completed' AND
			DATE(ended_at, 'localtime') = DATE('now', 'localtime')
		LIMIT 1
	`).get();

	res.send({
		error: false,
		session: Boolean(activeSession),
		session_id: activeSession?.id ?? null,
		completed_today: Boolean(completedToday),
	});
});

router.post('/abandon', async (req, res) => {
	const result = db.prepare(`
		UPDATE
			study_sessions
		SET
			status = 'abandoned',
			ended_at = CURRENT_TIMESTAMP,
			updated_at = CURRENT_TIMESTAMP
		WHERE
			status = 'active'
	`).run();

	res.send({
		error: false,
		abandoned: result.changes > 0,
	});
});

router.post('/rating', async (req, res) => {
	const sessionId = Number(req.body.session);
	const kanjiId = Number(req.body.kanji_id);
	const notaRecebida = req.body.nota;

	const notasNumericas = {
		1: 'terrible',
		2: 'bad',
		3: 'good',
		4: 'excellent',
	};

	const incrementos = {
		terrible: -1,
		bad: 0,
		good: 1,
		excellent: 2,
	};

	let rating = notaRecebida;

	if (
		typeof notaRecebida === 'number' ||
		(
			typeof notaRecebida === 'string' &&
			/^[1-4]$/.test(notaRecebida.trim())
		)
	) {
		rating = notasNumericas[Number(notaRecebida)];
	} else if (typeof notaRecebida === 'string') {
		rating = notaRecebida.trim().toLowerCase();
	}

	if (!Object.hasOwn(incrementos, rating)) {
		res.status(400).send({
			error: true,
			msg: 'Nota inválida. Use terrible, bad, good, excellent ou um número de 1 a 4.',
		});

		return;
	}

	const saveRating = db.transaction(() => {
		const userKanji = db.prepare(`
			SELECT
				rating
			FROM
				user_kanji
			WHERE
				session_id = @sessionId AND
				kanji_id = @kanjiId
		`).get({
			sessionId,
			kanjiId,
		});

		if (!userKanji) {
			return {
				error: 'not_found',
			};
		}

		if (userKanji.rating !== null) {
			return {
				error: 'already_rated',
				rating: userKanji.rating,
			};
		}

		const incremento = incrementos[rating];

		const getCooldownDays = (seenCount) => {
			const baseCooldown = COOLDOWN_DAYS[
				Math.min(seenCount, COOLDOWN_DAYS.length - 1)
			];

			if (rating === 'terrible') {
				return 1;
			}

			if (rating === 'bad') {
				return Math.min(baseCooldown, 2);
			}

			return baseCooldown;
		};

		db.prepare(`
			UPDATE
				user_kanji
			SET
				rating = @rating,
				seen_at = CURRENT_TIMESTAMP
			WHERE
				session_id = @sessionId AND
				kanji_id = @kanjiId AND
				rating IS NULL
		`).run({
			sessionId,
			kanjiId,
			rating,
		});

		const currentKanjiStats = db.prepare(`
			SELECT
				seen_count
			FROM
				user_kanji_stats
			WHERE
				kanji_id = @kanjiId
		`).get({ kanjiId });

		const kanjiSeenCount = Math.max(
			0,
			Number(currentKanjiStats?.seen_count ?? 0) + incremento
		);

		const kanjiCooldownDays = getCooldownDays(kanjiSeenCount);

		db.prepare(`
			INSERT INTO user_kanji_stats (
				kanji_id,
				seen_count,
				cooldown_ends_at,
				updated_at
			)
			VALUES (
				@kanjiId,
				@seenCount,
				DATETIME(
					'now',
					'localtime',
					'start of day',
					'+' || @cooldownDays || ' days',
					'utc'
				),
				CURRENT_TIMESTAMP
			)
			ON CONFLICT (kanji_id)
			DO UPDATE SET
				seen_count = @seenCount,
				cooldown_ends_at = DATETIME(
					'now',
					'localtime',
					'start of day',
					'+' || @cooldownDays || ' days',
					'utc'
				),
				updated_at = CURRENT_TIMESTAMP
		`).run({
			kanjiId,
			seenCount: kanjiSeenCount,
			cooldownDays: kanjiCooldownDays,
		});

		const words = db.prepare(`
			SELECT DISTINCT
				uw.word_id,
				uw.dictionary_id,
				COALESCE(uws.seen_count, 0) AS seen_count
			FROM
				user_words uw
			LEFT JOIN
				user_word_stats uws
			ON
				uws.word_id = uw.word_id AND
				uws.dictionary_id = uw.dictionary_id
			WHERE
				uw.session_id = @sessionId AND
				uw.kanji_id = @kanjiId
		`).all({
			sessionId,
			kanjiId,
		});

		const saveWordStats = db.prepare(`
			INSERT INTO user_word_stats (
				word_id,
				dictionary_id,
				seen_count,
				cooldown_ends_at,
				updated_at
			)
			VALUES (
				@wordId,
				@dictionaryId,
				@seenCount,
				DATETIME(
					'now',
					'localtime',
					'start of day',
					'+' || @cooldownDays || ' days',
					'utc'
				),
				CURRENT_TIMESTAMP
			)
			ON CONFLICT (word_id, dictionary_id)
			DO UPDATE SET
				seen_count = @seenCount,
				cooldown_ends_at = DATETIME(
					'now',
					'localtime',
					'start of day',
					'+' || @cooldownDays || ' days',
					'utc'
				),
				updated_at = CURRENT_TIMESTAMP
		`);

		for (const word of words) {
			const wordSeenCount = Math.max(
				0,
				Number(word.seen_count) + incremento
			);

			saveWordStats.run({
				wordId: word.word_id,
				dictionaryId: word.dictionary_id,
				seenCount: wordSeenCount,
				cooldownDays: getCooldownDays(wordSeenCount),
			});
		}

		const pendingKanjis = db.prepare(`
			SELECT
				COUNT(*)
			FROM
				user_kanji
			WHERE
				session_id = @sessionId AND
				rating IS NULL
		`).pluck().get({
			sessionId,
		});

		let completed = false;

		if (pendingKanjis === 0) {
			const result = db.prepare(`
				UPDATE
					study_sessions
				SET
					status = 'completed',
					ended_at = CURRENT_TIMESTAMP,
					updated_at = CURRENT_TIMESTAMP
				WHERE
					id = @sessionId AND
					status = 'active'
			`).run({
				sessionId,
			});

			completed = result.changes > 0;
		}

		return {
			error: null,
			completed,
			pendingKanjis,
			incremento,
			seenCount: kanjiSeenCount,
			cooldownDays: kanjiCooldownDays,
		};
	});

	const result = saveRating();

	if (result.error === 'not_found') {
		res.status(404).send({
			error: true,
			msg: 'O kanji não pertence à sessão informada.',
		});

		return;
	}

	if (result.error === 'already_rated') {
		res.status(409).send({
			error: true,
			msg: 'Este kanji já recebeu uma nota e não pode ser alterado.',
			rating: result.rating,
		});

		return;
	}

	res.send({
		error: false,
		rating,
		completed: result.completed,
		pendingKanjis: result.pendingKanjis,
		seenCountChange: result.incremento,
		seenCount: result.seenCount,
		cooldownDays: result.cooldownDays,
	});
});

function getChain(kanjiInicial, studyConfig) {
	let contagem = 0;
	let retorno = [];
	let kanjis = [kanjiInicial];
	let kanjiSet = new Set([kanjiInicial]);
	let dictionaryId = new Set();
	while (contagem !== studyConfig.kanjis) {
		let kanji = kanjis[contagem];
		if (!kanji) {
			break;
		}

		let words = db.prepare(`
			WITH score_kanji_resumo AS (
				SELECT
					COALESCE(uk.seen_count, 0) * 10 AS score_seen,

					CASE
						WHEN uk.cooldown_ends_at > CURRENT_TIMESTAMP
						THEN MAX(1, COALESCE(uk.seen_count, 0)) * 300
						ELSE 0
					END AS score_penalidade,

					COALESCE(k.frequency_rank, 5000) AS frequency,
					k.id AS kanji_id
				FROM
					kanjis k
				LEFT JOIN
					user_kanji_stats uk
				ON
					k.id = uk.kanji_id
				WHERE
					k.is_active = 1
			),

			score_word_resumo AS (
				SELECT
					COALESCE(uw.seen_count, 0) * 25 AS score_seen,
					CASE
						WHEN uw.cooldown_ends_at > CURRENT_TIMESTAMP
						THEN MAX(1, COALESCE(uw.seen_count, 0)) * 500
						ELSE 0
					END AS score_penalidade,
					uw.word_id
				FROM
					user_word_stats uw
			),

			word_kanji_score AS (
				SELECT
					wk.word_id,
					SUM(sk.score_seen + sk.score_penalidade + sk.frequency) AS kanji_score
				FROM
					words_kanji wk
				INNER JOIN
					score_kanji_resumo sk
				ON
					sk.kanji_id = wk.kanji_id
				GROUP BY
					wk.word_id
			)

			SELECT
				w.id,
				w.dictionary_id,
				w.writing,
				w.reading,
				w.furigana_json,
				w.meanings_json,
				w.part_of_speech_json,
				w.kanji_tags_json,
				w.kana_tags_json,
				w.kanji_common,
				w.reading_common,
				CASE
					WHEN uws_presence.word_id IS NULL THEN 1
					ELSE 0
				END AS is_new,
				w.score_base + COALESCE(wks.kanji_score, 0) + COALESCE(sw.score_seen, 0) + COALESCE(sw.score_penalidade, 0) AS score_final,
				(
					SELECT
						group_concat(kanji, '/')
					FROM
						words_kanji
					WHERE
						word_id = w.id
				) as kanjis
			FROM
				words w
			LEFT JOIN
				word_kanji_score wks
			ON
				wks.word_id = w.id
			LEFT JOIN
				score_word_resumo sw
			ON
				sw.word_id = w.id
			LEFT JOIN
				user_word_stats uws_presence
			ON
				uws_presence.word_id = w.id AND
				uws_presence.dictionary_id = w.dictionary_id
			INNER JOIN
				words_kanji wk
			ON
				wk.word_id = w.id
			WHERE
				wk.kanji = @kanji AND
				w.is_active = 1
			ORDER BY
				score_final DESC
		`).all({ kanji });

		let kanjiObj = db.prepare(`
			SELECT
				COALESCE(uk.seen_count, 0) * 10 +
				CASE
					WHEN uk.cooldown_ends_at > CURRENT_TIMESTAMP
					THEN MAX(1, COALESCE(uk.seen_count, 0)) * 300
					ELSE 0
				END +
				COALESCE(k.frequency_rank, 5000) AS score,
				k.id,
				k.kanji,
				CASE
					WHEN uk.kanji_id IS NULL THEN 1
					ELSE 0
				END AS is_new,
				k.unicode,
				k.meanings_json,
				k.on_readings_json,
				k.kun_readings_json,
				k.nanori_json,
				k.stroke_count,
				k.frequency_rank,
				k.grade,
				k.jlpt_old_level,
				k.radicals_json
			FROM
				kanjis k
			LEFT JOIN
				user_kanji_stats uk
			ON
				k.id = uk.kanji_id
			WHERE
				k.kanji = @kanji AND
				k.is_active = 1
		`).all({ kanji })[0];

		if (!kanjiObj) {
			break;
		}

		kanjiObj.words = [];

		try {
			kanjiObj.meanings_json = JSON.parse(kanjiObj.meanings_json);
			kanjiObj.on_readings_json = JSON.parse(kanjiObj.on_readings_json);
			kanjiObj.kun_readings_json = JSON.parse(kanjiObj.kun_readings_json);
			kanjiObj.nanori_json = JSON.parse(kanjiObj.nanori_json);
			kanjiObj.radicals_json = JSON.parse(kanjiObj.radicals_json);
		} catch (err) {
			kanjiObj.meanings_json = null;
			kanjiObj.on_readings_json = null;
			kanjiObj.kun_readings_json = null;
			kanjiObj.nanori_json = null;
			kanjiObj.radicals_json = null;
		}

		let partsOfSpeech = new Map();
		let multipleKanjiSelected = false;

		for (let c = studyConfig.words; c > 0; c--) {
			let bestScore = Infinity;
			let bestIndex = -1;

			// The lowest score is at the end of the array.
			let i = words.length - 1;
			let a = 0;
			while (i >= 0) {
				a++;
				if (typeof words[i].part_of_speech_json !== 'object') {
					try {
						words[i].part_of_speech_json = JSON.parse(words[i].part_of_speech_json);
					} catch (err) {
						words[i].part_of_speech_json = [];
					}
				}

				// Another reading of this word has already been selected, skip it.
				if (dictionaryId.has(words[i].dictionary_id)) {
					i--;
					continue;
				}

				if (!multipleKanjiSelected && c === 1 && !words[i].kanjis.split('/').some(k => !kanjiSet.has(k))) {
					i--;
					continue;
				}

				let score = words[i].score_final;
				if (score > bestScore) {
					break;
				}

				let penalidade = 0;
				for (const part of words[i].part_of_speech_json) {
					let penalty = partsOfSpeech.get(part)
					if (partsOfSpeech.has(part) && penalidade < penalty) {
						penalidade = penalty;
					}
				}

				let endScore = score + penalidade;

				if (endScore < bestScore) {
					bestScore = endScore;
					bestIndex = i;
				} else if (endScore === bestScore) {
					let bestWord = words[bestIndex];

					let bestKanjiCount = bestWord.kanjis.split("/").length;
					let currentKanjiCount = words[i].kanjis.split("/").length;

					let shouldReplace = false;

					if (bestWord.reading_common !== words[i].reading_common) {
						shouldReplace = words[i].reading_common > bestWord.reading_common;
					} else if (bestWord.kanji_common !== words[i].kanji_common) {
						shouldReplace = words[i].kanji_common > bestWord.kanji_common;
					} else if (bestKanjiCount !== currentKanjiCount) {
						shouldReplace = currentKanjiCount < bestKanjiCount;
					} else if (words[i].writing.length !== bestWord.writing.length) {
						shouldReplace = words[i].writing.length < bestWord.writing.length;
					} else if (words[i].reading.length !== bestWord.reading.length) {
						shouldReplace = words[i].reading.length < bestWord.reading.length;
					} else {
						shouldReplace = Number(words[i].dictionary_id) < Number(bestWord.dictionary_id);
					}

					if (shouldReplace) {
						bestIndex = i;
					}
				}

				i--;
			}

			// In this case, we tried looking for a kanji to continue the chain, and couldn't find it.
			if (bestIndex === -1 && words.length && !multipleKanjiSelected) {
				multipleKanjiSelected = true;
				c++;
				continue;
			} else if (bestIndex === -1) {
				break;
			}

			let [word] = words.splice(bestIndex, 1);

			try {
				if (word.furigana_json) {
					word.furigana_json = JSON.parse(word.furigana_json);
				}

				word.meanings_json = JSON.parse(word.meanings_json);
				word.kanji_tags_json = JSON.parse(word.kanji_tags_json);
				word.kana_tags_json = JSON.parse(word.kana_tags_json);
			} catch (err) {
				word.meanings_json = null;
				word.kanji_tags_json = null;
				word.kana_tags_json = null;
			}

			dictionaryId.add(word.dictionary_id);
			for (const part of word.part_of_speech_json) {
				partsOfSpeech.set(part, (partsOfSpeech.get(part) || 0) + 50);
			}

			if (word.kanjis.includes('/')) {
				if (kanjiSet.size < studyConfig.kanjis) {
					for (const kanjiChar of word.kanjis.split('/')) {
						if (kanjiSet.has(kanjiChar)) {
							continue;
						}

						kanjiSet.add(kanjiChar);
						kanjis.push(kanjiChar);
						multipleKanjiSelected = true;

						if (kanjiSet.size === studyConfig.kanjis) {
							break;
						}
					}
				} else {
					multipleKanjiSelected = true;
				}
			}

			kanjiObj.words.push(word);
		}

		retorno.push(kanjiObj);
		contagem++;
	}

	return retorno;
}

function getChainFromSession(id) {
	const sessionId = Number(id);

	if (!Number.isInteger(sessionId) || sessionId <= 0) {
		throw new Error("ID de sessão inválido.");
	}

	const session = db.prepare(`
		SELECT
			id,
			started_at,
			ended_at,
			status
		FROM
			study_sessions
		WHERE
			id = @sessionId
	`).get({ sessionId });

	if (!session) {
		throw new Error("Sessão não encontrada.");
	}

	const kanjis = db.prepare(`
		SELECT
			COALESCE(uks.seen_count, 0) * 10 +
			CASE
				WHEN uks.cooldown_ends_at > CURRENT_TIMESTAMP
				THEN MAX(1, COALESCE(uks.seen_count, 0)) * 300
				ELSE 0
			END +
			COALESCE(k.frequency_rank, 5000) AS score,

			k.id,
			k.kanji,
			CASE
				WHEN uks.kanji_id IS NULL THEN 1
				ELSE 0
			END AS is_new,
			k.unicode,
			k.meanings_json,
			k.on_readings_json,
			k.kun_readings_json,
			k.nanori_json,
			k.stroke_count,
			k.frequency_rank,
			k.grade,
			k.jlpt_old_level,
			k.radicals_json,

			uk.position,
			uk.rating,
			uk.seen_at
		FROM
			user_kanji uk
		INNER JOIN
			kanjis k
		ON
			k.id = uk.kanji_id
		LEFT JOIN
			user_kanji_stats uks
		ON
			uks.kanji_id = k.id
		WHERE
			uk.session_id = @sessionId
		ORDER BY
			uk.position ASC
	`).all({ sessionId });

	const words = db.prepare(`
		WITH score_kanji_resumo AS (
			SELECT
				COALESCE(uks.seen_count, 0) * 10 AS score_seen,

				CASE
					WHEN uks.cooldown_ends_at > CURRENT_TIMESTAMP
						THEN MAX(1, COALESCE(uks.seen_count, 0)) * 300
					ELSE 0
				END AS score_penalidade,

				COALESCE(k.frequency_rank, 5000) AS frequency,
				k.id AS kanji_id
			FROM
				kanjis k
			LEFT JOIN
				user_kanji_stats uks
			ON
				uks.kanji_id = k.id
		),

		score_word_resumo AS (
			SELECT
				COALESCE(uws.seen_count, 0) * 25 AS score_seen,

				CASE
					WHEN uws.cooldown_ends_at > CURRENT_TIMESTAMP
						THEN MAX(1, COALESCE(uws.seen_count, 0)) * 500
					ELSE 0
				END AS score_penalidade,

				uws.word_id
			FROM
				user_word_stats uws
		),

		word_kanji_score AS (
			SELECT
				wk.word_id,

				SUM(
					sk.score_seen +
					sk.score_penalidade +
					sk.frequency
				) AS kanji_score
			FROM
				words_kanji wk
			INNER JOIN
				score_kanji_resumo sk
			ON
				sk.kanji_id = wk.kanji_id
			GROUP BY
				wk.word_id
		)

		SELECT
			uw.kanji_id AS session_kanji_id,

			w.id,
			w.dictionary_id,
			w.writing,
			w.reading,
			w.furigana_json,
			w.meanings_json,
			w.part_of_speech_json,
			w.kanji_tags_json,
			w.kana_tags_json,
			w.kanji_common,
			w.reading_common,
			CASE
				WHEN uws_presence.word_id IS NULL THEN 1
				ELSE 0
			END AS is_new,

			w.score_base +
			COALESCE(wks.kanji_score, 0) +
			COALESCE(swr.score_seen, 0) +
			COALESCE(swr.score_penalidade, 0) AS score_final,

			(
				SELECT
					group_concat(wk2.kanji, '/')
				FROM
					words_kanji wk2
				WHERE
					wk2.word_id = w.id
			) AS kanjis
		FROM
			user_words uw
		INNER JOIN
			words w
		ON
			w.id = uw.word_id
		LEFT JOIN
			word_kanji_score wks
		ON
			wks.word_id = w.id
		LEFT JOIN
			score_word_resumo swr
		ON
			swr.word_id = w.id
		LEFT JOIN
			user_word_stats uws_presence
		ON
			uws_presence.word_id = uw.word_id AND
			uws_presence.dictionary_id = uw.dictionary_id
		WHERE
			uw.session_id = @sessionId
		ORDER BY
			uw.id ASC
	`).all({ sessionId });

	const parseJson = (value, fallback = []) => {
		if (value === null || value === undefined || value === "") {
			return fallback;
		}

		if (typeof value === "object") {
			return value;
		}

		try {
			return JSON.parse(value);
		} catch {
			return fallback;
		}
	};

	const wordsByKanji = new Map();

	for (const word of words) {
		const kanjiId = word.session_kanji_id;

		word.furigana_json = parseJson(word.furigana_json, null);
		word.meanings_json = parseJson(word.meanings_json);
		word.part_of_speech_json = parseJson(word.part_of_speech_json);
		word.kanji_tags_json = parseJson(word.kanji_tags_json);
		word.kana_tags_json = parseJson(word.kana_tags_json);

		delete word.session_kanji_id;

		if (!wordsByKanji.has(kanjiId)) {
			wordsByKanji.set(kanjiId, []);
		}

		wordsByKanji.get(kanjiId).push(word);
	}

	for (const kanjiObj of kanjis) {
		kanjiObj.meanings_json = parseJson(kanjiObj.meanings_json);
		kanjiObj.on_readings_json = parseJson(kanjiObj.on_readings_json);
		kanjiObj.kun_readings_json = parseJson(kanjiObj.kun_readings_json);
		kanjiObj.nanori_json = parseJson(kanjiObj.nanori_json);
		kanjiObj.radicals_json = parseJson(kanjiObj.radicals_json);

		kanjiObj.words = wordsByKanji.get(kanjiObj.id) ?? [];
	}

	return kanjis;
}

function insertSessionFromChain(chain) {
	if (!Array.isArray(chain) || chain.length === 0) {
		throw new Error("Não é possível criar uma sessão com uma corrente vazia.");
	}

	const insertSession = db.prepare(`
		INSERT INTO study_sessions DEFAULT VALUES
	`);

	const insertKanji = db.prepare(`
		INSERT INTO user_kanji (
			session_id,
			kanji_id,
			position,
			rating
		)
		VALUES (
			@sessionId,
			@kanjiId,
			@position,
			NULL
		)
	`);

	const insertWord = db.prepare(`
		INSERT INTO user_words (
			session_id,
			word_id,
			dictionary_id,
			kanji_id
		)
		VALUES (
			@sessionId,
			@wordId,
			@dictionaryId,
			@kanjiId
		)
	`);

	const createSession = db.transaction((sessionChain) => {
		const activeSession = db.prepare(`
			SELECT
				id
			FROM
				study_sessions
			WHERE
				status = 'active'
			LIMIT 1
		`).get();

		if (activeSession) {
			throw new Error(
				`Já existe uma sessão ativa com o ID ${activeSession.id}.`
			);
		}

		const sessionResult = insertSession.run();
		const sessionId = Number(sessionResult.lastInsertRowid);

		for (let position = 0; position < sessionChain.length; position++) {
			const kanjiObj = sessionChain[position];

			if (!Number.isInteger(Number(kanjiObj.id))) {
				throw new Error(
					`O kanji da posição ${position} não possui um ID válido.`
				);
			}

			const kanjiId = Number(kanjiObj.id);

			insertKanji.run({
				sessionId,
				kanjiId,
				position,
			});

			if (!Array.isArray(kanjiObj.words)) {
				continue;
			}

			for (const word of kanjiObj.words) {
				if (!Number.isInteger(Number(word.id))) {
					throw new Error(
						`Uma palavra do kanji ${kanjiObj.kanji} não possui um ID válido.`
					);
				}

				if (
					word.dictionary_id === null ||
					word.dictionary_id === undefined ||
					word.dictionary_id === ""
				) {
					throw new Error(
						`A palavra ${word.writing || word.reading || word.id} não possui dictionary_id.`
					);
				}

				insertWord.run({
					sessionId,
					wordId: Number(word.id),
					dictionaryId: String(word.dictionary_id),
					kanjiId,
				});
			}
		}

		return sessionId;
	});

	return createSession(chain);
}

export default router;
