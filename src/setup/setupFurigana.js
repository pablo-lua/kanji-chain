import fs from "fs";
import path from "path";

import connectDatabase, {
	getDatabasePath,
} from "../db/db.js";
import {
	findFileRecursive,
	ensureDir,
	unzipFile,
} from "../utils/file.js";
import {
	downloadFile,
	fetchJson,
} from "../utils/net.js";

const DATA_DIR = path.dirname(getDatabasePath());
const DOWNLOADS_DIR = path.join(DATA_DIR, "downloads");
const RAW_DIR = path.join(DATA_DIR, "raw");

const REPO = "Doublevil/JmdictFurigana";
const GITHUB_LATEST_RELEASE_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
const IMPORT_CHUNK_SIZE = 5000;

function mapFuriganaEntry(entry) {
	return {
		text: entry.text,
		reading: entry.reading,
		furiganaJson: JSON.stringify(entry.furigana ?? []),
	};
}

function yieldToEventLoop() {
	return new Promise((resolve) => {
		setImmediate(resolve);
	});
}

async function reportProgress(onProgress, message) {
	console.log(message);

	if (typeof onProgress === "function") {
		await onProgress(message);
	}
}

async function importFurigana(entries, { onProgress } = {}) {
	const db = connectDatabase();

	const resetFurigana = db.prepare(`
		UPDATE
			words
		SET
			furigana_json = NULL
		WHERE
			is_active = 1
	`);

	const updateWordFurigana = db.prepare(`
		UPDATE
			words
		SET
			furigana_json = @furiganaJson
		WHERE
			writing = @text AND
			reading = @reading AND
			is_active = 1
	`);

	const resetTransaction = db.transaction(() => {
		return resetFurigana.run().changes;
	});

	const importChunk = db.transaction((chunk) => {
		let updatedWords = 0;
		let skippedEntries = 0;
		let notFoundEntries = 0;

		for (const entry of chunk) {
			const furiganaEntry = mapFuriganaEntry(entry);

			if (
				!furiganaEntry.text ||
				!furiganaEntry.reading ||
				!furiganaEntry.furiganaJson
			) {
				skippedEntries++;
				continue;
			}

			const result = updateWordFurigana.run(furiganaEntry);

			if (result.changes === 0) {
				notFoundEntries++;
				continue;
			}

			updatedWords += result.changes;
		}

		return {
			updatedWords,
			skippedEntries,
			notFoundEntries,
		};
	});

	await reportProgress(
		onProgress,
		"Limpando o furigana anterior das palavras ativas..."
	);

	const clearedWords = resetTransaction();

	await reportProgress(
		onProgress,
		`Furigana anterior removido de ${clearedWords.toLocaleString("pt-BR")} palavras. Iniciando a aplicação dos dados novos...`
	);

	await yieldToEventLoop();

	const totals = {
		updatedWords: 0,
		skippedEntries: 0,
		notFoundEntries: 0,
	};

	const totalEntries = entries.length;
	const startedAt = Date.now();

	for (
		let startIndex = 0;
		startIndex < totalEntries;
		startIndex += IMPORT_CHUNK_SIZE
	) {
		const endIndex = Math.min(
			startIndex + IMPORT_CHUNK_SIZE,
			totalEntries
		);
		const chunk = entries.slice(startIndex, endIndex);
		const chunkResult = importChunk(chunk);

		totals.updatedWords += chunkResult.updatedWords;
		totals.skippedEntries += chunkResult.skippedEntries;
		totals.notFoundEntries += chunkResult.notFoundEntries;

		const processedEntries = endIndex;
		const percentage = totalEntries === 0
			? 100
			: Math.floor((processedEntries / totalEntries) * 100);
		const elapsedSeconds = Math.max(
			1,
			Math.round((Date.now() - startedAt) / 1000)
		);

		await reportProgress(
			onProgress,
			`Aplicando furigana: ${processedEntries.toLocaleString("pt-BR")} / ${totalEntries.toLocaleString("pt-BR")} (${percentage}%) - ${elapsedSeconds}s.`
		);

		await yieldToEventLoop();
	}

	await reportProgress(
		onProgress,
		`Furigana concluído: ${totals.updatedWords.toLocaleString("pt-BR")} palavras atualizadas.`
	);

	return totals;
}

async function getLatestJmdictFuriganaAsset() {
	const release = await fetchJson(GITHUB_LATEST_RELEASE_URL);

	const asset = release.assets.find((asset) =>
		/^JmdictFurigana.*\.json\.zip$/i.test(asset.name)
	);

	if (!asset) {
		const availableAssets = release.assets
			.map((asset) => asset.name)
			.join(", ");

		throw new Error(
			`Asset JmdictFurigana JSON não encontrado. Assets disponíveis: ${availableAssets}`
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
			console.warn(
				`Não foi possível remover o arquivo temporário ${target.path}:`,
				error
			);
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
			console.warn(
				`Não foi possível remover a pasta temporária ${directory}:`,
				error
			);
		}
	}
}

export async function setupFurigana({ onProgress } = {}) {
	ensureDir(DATA_DIR);
	ensureDir(DOWNLOADS_DIR);
	ensureDir(RAW_DIR);

	const { release, asset } = await getLatestJmdictFuriganaAsset();
	const zipPath = path.join(DOWNLOADS_DIR, asset.name);
	const extractDir = path.join(RAW_DIR, "jmdict-furigana");

	try {
		await reportProgress(
			onProgress,
			`Baixando ${asset.name}...`
		);
		await downloadFile(asset.browser_download_url, zipPath);

		await reportProgress(
			onProgress,
			"Descompactando JmdictFurigana..."
		);
		unzipFile(zipPath, extractDir);

		const jsonPath = findFileRecursive(
			extractDir,
			/^JmdictFurigana.*\.json$/i
		);

		if (!jsonPath) {
			throw new Error(
				"Arquivo JSON do JmdictFurigana não encontrado após descompactar."
			);
		}

		await reportProgress(
			onProgress,
			`Lendo ${jsonPath}...`
		);

		const rawJson = fs
			.readFileSync(jsonPath, "utf8")
			.replace(/^\uFEFF/, "");

		await reportProgress(
			onProgress,
			"Interpretando o arquivo do JmdictFurigana..."
		);
		await yieldToEventLoop();

		const data = JSON.parse(rawJson);

		if (!Array.isArray(data)) {
			throw new Error(
				"JmdictFurigana inválido: o JSON raiz deveria ser um array."
			);
		}

		await reportProgress(
			onProgress,
			`${data.length.toLocaleString("pt-BR")} entradas de furigana carregadas.`
		);

		const importResult = await importFurigana(data, {
			onProgress,
		});

		return {
			ok: true,
			release: {
				name: release.name,
				tag: release.tag_name,
			},
			jmdictFurigana: {
				asset: asset.name,
				jsonFile: path.basename(jsonPath),
				totalEntries: data.length,
				updatedWords: importResult.updatedWords,
				skippedEntries: importResult.skippedEntries,
				notFoundEntries: importResult.notFoundEntries,
			},
		};
	} finally {
		console.log("Limpando arquivos temporários do JmdictFurigana...");
		cleanupTemporaryFiles(zipPath, extractDir);
	}
}
