import fs from "fs";
import path from "path";
import connectDatabase, {
	getDatabasePath,
} from "../db/db.js";
import { findFileRecursive, ensureDir, unzipFile } from "../utils/file.js";
import { downloadFile, fetchJson } from "../utils/net.js";

const DATA_DIR = path.dirname(getDatabasePath());
const DOWNLOADS_DIR = path.join(
	DATA_DIR,
	"downloads"
);
const RAW_DIR = path.join(
	DATA_DIR,
	"raw"
);

const REPO = "scriptin/jmdict-simplified";
const GITHUB_LATEST_RELEASE_URL = `https://api.github.com/repos/${REPO}/releases/latest`;

function mapKanjidicCharacter(character) {
	const groups = character.readingMeaning?.groups ?? [];

	let ucs = character.codepoints?.find((codepoint) => codepoint.type === 'ucs');
	const unicode = ucs ? ucs.value.toLowerCase().padStart(5, '0') : null;

	let meanings = groups.flatMap(group => group.meanings).map(meaning => meaning.value);
	let readings = groups.flatMap(group => group.readings);

	const onReadings = readings.filter(r => r.type === 'ja_on').map(r => r.value);
	const kunReadings = readings.filter(r => r.type === 'ja_kun').map(r => r.value);

	return {
		kanji: character.literal,
		unicode,

		meaningsJson: JSON.stringify(meanings),

		onReadingsJson: JSON.stringify(onReadings),
		kunReadingsJson: JSON.stringify(kunReadings),
		nanoriJson: JSON.stringify(character.readingMeaning?.nanori ?? []),

		strokeCount: character.misc?.strokeCounts?.[0] ?? null,
		frequencyRank: character.misc?.frequency ?? null,
		grade: character.misc?.grade ?? null,
		jlptOldLevel: character.misc?.jlptLevel ?? null,

		radicalsJson: JSON.stringify(character.radicals ?? []),
	};
}

function importCharacters(characters) {
	const db = connectDatabase();

	const deactivateKanjis = db.prepare(`
		UPDATE kanjis
		SET is_active = 0
	`);

	const insertKanji = db.prepare(`
		INSERT INTO kanjis (
			kanji,
			unicode,
			meanings_json,
			on_readings_json,
			kun_readings_json,
			nanori_json,
			stroke_count,
			frequency_rank,
			grade,
			jlpt_old_level,
			radicals_json,
			is_active
		)
		VALUES (
			@kanji,
			@unicode,
			@meaningsJson,
			@onReadingsJson,
			@kunReadingsJson,
			@nanoriJson,
			@strokeCount,
			@frequencyRank,
			@grade,
			@jlptOldLevel,
			@radicalsJson,
			1
		)
		ON CONFLICT(kanji) DO UPDATE SET
			unicode = excluded.unicode,
			meanings_json = excluded.meanings_json,
			on_readings_json = excluded.on_readings_json,
			kun_readings_json = excluded.kun_readings_json,
			nanori_json = excluded.nanori_json,
			stroke_count = excluded.stroke_count,
			frequency_rank = excluded.frequency_rank,
			grade = excluded.grade,
			jlpt_old_level = excluded.jlpt_old_level,
			radicals_json = excluded.radicals_json,
			is_active = 1
	`);

	const transaction = db.transaction((characters) => {
		deactivateKanjis.run();

		let imported = 0;
		let skipped = 0;

		for (const character of characters) {
			const kanji = mapKanjidicCharacter(character);

			if (!kanji.kanji || !kanji.unicode) {
				skipped++;
				continue;
			}

			insertKanji.run(kanji);
			imported++;
		}

		return {
			imported,
			skipped,
		};
	});

	return transaction(characters);
}



async function getLatestKanjidicAsset() {
	const release = await fetchJson(GITHUB_LATEST_RELEASE_URL);

	const asset = release.assets.find((asset) =>
		/^kanjidic2-en.*\.json\.zip$/i.test(asset.name)
	);

	if (!asset) {
		const availableAssets = release.assets
			.map((asset) => asset.name)
			.join(", ");

		throw new Error(
			`Asset KANJIDIC2 inglês não encontrado. Assets disponíveis: ${availableAssets}`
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

export async function setupKanji() {
	ensureDir(DATA_DIR);
	ensureDir(DOWNLOADS_DIR);
	ensureDir(RAW_DIR);

	const { release, asset } = await getLatestKanjidicAsset();
	const zipPath = path.join(DOWNLOADS_DIR, asset.name);
	const extractDir = path.join(RAW_DIR, "kanjidic2");

	try {
		console.log(`Baixando ${asset.name}...`);
		await downloadFile(asset.browser_download_url, zipPath);

		console.log("Descompactando KANJIDIC2...");
		unzipFile(zipPath, extractDir);

		const jsonPath = findFileRecursive(
			extractDir,
			/^kanjidic2-en.*\.json$/i
		);

		if (!jsonPath) {
			throw new Error("Arquivo JSON do KANJIDIC2 não encontrado após descompactar.");
		}

		console.log(`Lendo ${jsonPath}...`);

		const data = JSON.parse(fs.readFileSync(jsonPath, "utf8"));

		if (!Array.isArray(data.characters)) {
			throw new Error("KANJIDIC2 inválido: campo characters não encontrado.");
		}

		const importResult = importCharacters(data.characters);

		return {
			ok: true,
			release: {
				name: release.name,
				tag: release.tag_name,
			},
			kanjidic: {
				asset: asset.name,
				jsonFile: path.basename(jsonPath),
				totalCharacters: data.characters.length,
				imported: importResult.imported,
				skipped: importResult.skipped,
			},
		};
	} finally {
		cleanupTemporaryFiles(zipPath, extractDir);
	}
}
