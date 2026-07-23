import fs from "fs";
import path from "path";
import connectDatabase, {
	getDatabasePath,
} from "../db/db.js";

import { findFileRecursive, ensureDir, unzipFile } from "../utils/file.js";
import { downloadFile, fetchJson } from "../utils/net.js";

const DATA_DIR = path.dirname(getDatabasePath());
const DOWNLOADS_DIR = path.join(DATA_DIR, "downloads");
const RAW_DIR = path.join(DATA_DIR, "raw");

const REPO = "scriptin/jmdict-simplified";
const GITHUB_LATEST_RELEASE_URL = `https://api.github.com/repos/${REPO}/releases/latest`;

function kanaAppliesToWriting(kanaEntry, writingText) {
	const appliesToKanji = kanaEntry.appliesToKanji ?? ["*"];
	if (appliesToKanji.includes("*")) {
		return true;
	}
	if (appliesToKanji.length === 0) {
		return false;
	}
	return appliesToKanji.includes(writingText);
}

function isKanaOnlyReading(kanaEntry, kanjiEntries) {
	if (!kanjiEntries.length) {
		return true;
	}
	const appliesToKanji = kanaEntry.appliesToKanji ?? ["*"];
	return appliesToKanji.length === 0;
}

function senseAppliesToValue(appliesToList, value) {
	if (!Array.isArray(appliesToList) || appliesToList.length === 0) {
		return true;
	}
	if (appliesToList.includes("*")) {
		return true;
	}
	if (value === null || value === undefined) {
		return false;
	}
	return appliesToList.includes(value);
}

function mapSense(sense) {
	return {
		partOfSpeech: sense.partOfSpeech ?? [],
		appliesToKanji: sense.appliesToKanji ?? ["*"],
		appliesToKana: sense.appliesToKana ?? ["*"],
		related: sense.related ?? [],
		antonym: sense.antonym ?? [],
		field: sense.field ?? [],
		dialect: sense.dialect ?? [],
		misc: sense.misc ?? [],
		info: sense.info ?? [],
		languageSource: sense.languageSource ?? [],
		gloss: sense.gloss ?? [],
	};
}

function getPartOfSpeechFromSenses(senses) {
	const partsOfSpeech = new Set();
	for (const sense of senses) {
		for (const partOfSpeech of sense.partOfSpeech ?? []) {
			partsOfSpeech.add(partOfSpeech);
		}
	}
	return [...partsOfSpeech];
}

function getTagPenalty(tags) {
	const penalties = {
		sK: 2000,
		sk: 2000,
		rK: 1000,
		rk: 1000,
		oK: 1000,
		ok: 1000,
		ateji: 500,
		gikun: 300,
		iK: 300,
		ik: 300,
	};
	let penalty = 0;
	for (const tag of tags ?? []) {
		penalty += penalties[tag] ?? 0;
	}
	return penalty;
}

function getBestSensePenalty(senses) {
	const penalties = {
		obs: 5000,
		arch: 3000,
		rare: 2000,
		uk: 1500,
		dated: 1200,
		hist: 1000,
		poet: 600,
		quote: 600,
		proverb: 500,
		"m-sl": 500,
		"net-sl": 400,
		sl: 300,
		chn: 300,
		form: 150,
	};
	if (!Array.isArray(senses) || senses.length === 0) {
		return 0;
	}
	let bestPenalty = Infinity;
	for (const sense of senses) {
		let sensePenalty = 0;
		for (const tag of sense.misc ?? []) {
			sensePenalty += penalties[tag] ?? 0;
		}
		if (sensePenalty < bestPenalty) {
			bestPenalty = sensePenalty;
		}
		if (bestPenalty === 0) {
			break;
		}
	}
	return Number.isFinite(bestPenalty) ? bestPenalty : 0;
}

function calculateScoreBase({
	writing,
	kanjiEntry,
	kanaEntry,
	senses,
}) {
	let score = 0;
	if (!writing) {
		score += 10000;
	}
	if (writing && !kanjiEntry?.common) {
		score += 300;
	}
	if (!kanaEntry?.common) {
		score += 150;
	}
	if (writing && /[0-9０-９]/u.test(writing)) {
		score += 500;
	}
	if (writing && /[A-Za-zＡ-Ｚａ-ｚ]/u.test(writing)) {
		score += 500;
	}
	score += getTagPenalty(kanjiEntry?.tags ?? []);
	score += getTagPenalty(kanaEntry?.tags ?? []);
	score += getBestSensePenalty(senses);
	return score;
}

function mapJmdictWord(entry, kanjiEntry, kanaEntry) {
	const writing = kanjiEntry?.text ?? null;
	const reading = kanaEntry.text;
	const senses = (entry.sense ?? [])
		.filter(
			(sense) =>
				senseAppliesToValue(
					sense.appliesToKanji,
					writing
				) &&
				senseAppliesToValue(
					sense.appliesToKana,
					reading
				)
		)
		.map(mapSense);
	return {
		dictionaryId: entry.id,
		writing,
		reading,
		furiganaJson: null,
		meaningsJson: JSON.stringify(senses),
		partOfSpeechJson: JSON.stringify(
			getPartOfSpeechFromSenses(senses)
		),
		kanjiTagsJson: JSON.stringify(
			kanjiEntry?.tags ?? []
		),
		kanaTagsJson: JSON.stringify(
			kanaEntry.tags ?? []
		),
		kanjiCommon: kanjiEntry?.common ? 1 : 0,
		readingCommon: kanaEntry.common ? 1 : 0,
		scoreBase: calculateScoreBase({
			writing,
			kanjiEntry,
			kanaEntry,
			senses,
		}),
	};
}

function buildWordRows(entry) {
	const rows = [];
	const kanjiEntries = entry.kanji ?? [];
	const kanaEntries = entry.kana ?? [];
	for (const kanjiEntry of kanjiEntries) {
		for (const kanaEntry of kanaEntries) {
			if (!kanaAppliesToWriting(kanaEntry, kanjiEntry.text)) {
				continue;
			}
			rows.push(
				mapJmdictWord(
					entry,
					kanjiEntry,
					kanaEntry
				)
			);
		}
	}
	for (const kanaEntry of kanaEntries) {
		if (!isKanaOnlyReading(kanaEntry, kanjiEntries)) {
			continue;
		}
		rows.push(mapJmdictWord(entry, null, kanaEntry));
	}
	return rows;
}

function importWords(entries) {
	const db = connectDatabase();
	const kanjiRows = db.prepare(`
		SELECT
			id, kanji
		FROM
			kanjis
		WHERE
			is_active = 1
	`).all();
	const kanjiByCharacter = new Map(
		kanjiRows.map((row) => [row.kanji, row.id])
	);
	const deactivateWords = db.prepare(`
		UPDATE words
		SET is_active = 0
	`);

	const insertWord = db.prepare(`
		INSERT INTO
		words (
			dictionary_id,
			writing,
			reading,
			furigana_json,
			meanings_json,
			part_of_speech_json,
			kanji_tags_json,
			kana_tags_json,
			kanji_common,
			reading_common,
			score_base,
			is_active
		)
		VALUES (
			@dictionaryId,
			@writing,
			@reading,
			@furiganaJson,
			@meaningsJson,
			@partOfSpeechJson,
			@kanjiTagsJson,
			@kanaTagsJson,
			@kanjiCommon,
			@readingCommon,
			@scoreBase,
			1
		)
		ON CONFLICT DO UPDATE SET
			furigana_json = excluded.furigana_json,
			meanings_json = excluded.meanings_json,
			part_of_speech_json = excluded.part_of_speech_json,
			kanji_tags_json = excluded.kanji_tags_json,
			kana_tags_json = excluded.kana_tags_json,
			kanji_common = excluded.kanji_common,
			reading_common = excluded.reading_common,
			score_base = excluded.score_base,
			is_active = 1
	`);
	const findWordId = db.prepare(`
		SELECT
			id
		FROM
			words
		WHERE
			dictionary_id = @dictionaryId AND
			reading = @reading AND
			(
				(
					writing IS NULL AND
					@writing IS NULL
				)
				OR writing = @writing
			) AND
			is_active = 1
	`);
	const deleteWordKanji = db.prepare(`
		DELETE FROM
			words_kanji
		WHERE
			word_id = @wordId
	`);
	const insertWordKanji = db.prepare(`
		INSERT OR IGNORE INTO
		words_kanji (
			word_id,
			kanji_id,
			kanji
		)
		VALUES (
			@wordId,
			@kanjiId,
			@kanji
		)
	`);
	const transaction = db.transaction((entries) => {
		deactivateWords.run();

		let importedWords = 0;
		let skippedWords = 0;
		let importedKanjiLinks = 0;
		let kanaOnlyWords = 0;
		for (const entry of entries) {
			const rows = buildWordRows(entry);
			for (const row of rows) {
				if (!row.dictionaryId || !row.reading) {
					skippedWords++;
					continue;
				}
				insertWord.run(row);
				const word = findWordId.get(row);
				if (!word) {
					skippedWords++;
					continue;
				}
				deleteWordKanji.run({
					wordId: word.id,
				});
				if (!row.writing) {
					kanaOnlyWords++;
				}
				if (row.writing) {
					for (const character of row.writing) {
						const kanjiId = kanjiByCharacter.get(character);
						if (!kanjiId) {
							continue;
						}
						insertWordKanji.run({
							wordId: word.id,
							kanjiId,
							kanji: character,
						});
						importedKanjiLinks++;
					}
				}
				importedWords++;
			}
		}
		return {
			importedWords,
			skippedWords,
			importedKanjiLinks,
			kanaOnlyWords,
		};
	});
	return transaction(entries);
}

async function getLatestJmdictAsset() {
	const release = await fetchJson(
		GITHUB_LATEST_RELEASE_URL
	);
	const asset = release.assets.find((asset) =>
		/^jmdict-eng.*\.json\.zip$/i.test(asset.name)
	);
	if (!asset) {
		const availableAssets = release.assets
			.map((asset) => asset.name)
			.join(", ");
		throw new Error(
			`Asset JMdict inglês não encontrado. Assets disponíveis: ${availableAssets}`
		);
	}
	return {
		release,
		asset,
	};
}

function cleanupTemporaryFiles(zipPath, extractDir) {
	const targets = [
		{ path: zipPath, recursive: false },
		{ path: extractDir, recursive: true },
	];
	for (const target of targets) {
		try {
			fs.rmSync(target.path, {
				recursive: target.recursive,
				force: true,
			});
		} catch (error) {
			console.warn(`Não foi possível remover o arquivo temporário ${target.path}:`, error);
		}
	}
	for (const directory of [DOWNLOADS_DIR, RAW_DIR]) {
		try {
			if (
				fs.existsSync(directory) &&
				fs.readdirSync(directory).length === 0
			) {
				fs.rmdirSync(directory);
			}
		} catch (error) {
			console.warn(`Não foi possível remover a pasta temporária ${directory}:`, error);
		}
	}
}

export async function setupWords() {
	ensureDir(DATA_DIR);
	ensureDir(DOWNLOADS_DIR);
	ensureDir(RAW_DIR);
	const { release, asset } = await getLatestJmdictAsset();
	const zipPath = path.join(DOWNLOADS_DIR, asset.name);
	const extractDir = path.join(RAW_DIR, "jmdict");
	try {
		console.log(`Baixando ${asset.name}...`);
		await downloadFile(asset.browser_download_url, zipPath);
		console.log("Descompactando JMdict...");
		unzipFile(zipPath, extractDir);
		const jsonPath = findFileRecursive(
			extractDir,
			/^jmdict-eng.*\.json$/i
		);
		if (!jsonPath) {
			throw new Error(
				"Arquivo JSON do JMdict não encontrado após descompactar."
			);
		}
		console.log(`Lendo ${jsonPath}...`);
		const data = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
		if (!Array.isArray(data.words)) {
			throw new Error("JMdict inválido: campo words não encontrado.");
		}
		const importResult = importWords(data.words);
		return {
			ok: true,
			release: {
				name: release.name,
				tag: release.tag_name,
			},
			jmdict: {
				asset: asset.name,
				jsonFile: path.basename(jsonPath),
				totalEntries: data.words.length,
				importedWords: importResult.importedWords,
				skippedWords: importResult.skippedWords,
				importedKanjiLinks: importResult.importedKanjiLinks,
				kanaOnlyWords: importResult.kanaOnlyWords,
			},
		};
	} finally {
		cleanupTemporaryFiles(zipPath, extractDir);
	}
}
