import { BrowserWindow, dialog } from "electron";
import Database from "better-sqlite3";
import fs from "fs";
import path from "path";

const UPDATE_INTERVAL_MS = 30 * 24 * 60 * 60 * 1000;
const UPDATE_RETRY_INTERVAL_MS = 24 * 60 * 60 * 1000;

let setupWindow = null;
let setupRunning = false;

function removeDatabaseFiles(databasePath) {
	for (const suffix of ["", "-shm", "-wal"]) {
		fs.rmSync(`${databasePath}${suffix}`, {
			force: true,
		});
	}
}

function ensureUpdateStateTable(database) {
	database.exec(`
		CREATE TABLE IF NOT EXISTS dictionary_update_state (
			id INTEGER PRIMARY KEY CHECK (id = 1),
			last_success_at TEXT,
			last_attempt_at TEXT,
			last_error TEXT
		);

		INSERT OR IGNORE INTO dictionary_update_state (id)
		VALUES (1);
	`);
}

function readUpdateState(databasePath) {
	const database = new Database(databasePath);

	try {
		ensureUpdateStateTable(database);

		return database.prepare(`
			SELECT
				last_success_at,
				last_attempt_at,
				last_error
			FROM dictionary_update_state
			WHERE id = 1
		`).get();
	} finally {
		database.close();
	}
}

function writeUpdateAttempt(databasePath) {
	const database = new Database(databasePath);

	try {
		ensureUpdateStateTable(database);

		database.prepare(`
			UPDATE dictionary_update_state
			SET
				last_attempt_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
				last_error = NULL
			WHERE id = 1
		`).run();
	} finally {
		database.close();
	}
}

function writeUpdateFailure(databasePath, error) {
	const database = new Database(databasePath);
	const message = error instanceof Error
		? error.message
		: String(error);

	try {
		ensureUpdateStateTable(database);

		database.prepare(`
			UPDATE dictionary_update_state
			SET
				last_attempt_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
				last_error = @message
			WHERE id = 1
		`).run({ message });
	} finally {
		database.close();
	}
}

function getUpdateDecision(databasePath) {
	const state = readUpdateState(databasePath);
	const now = Date.now();
	const lastSuccess = Date.parse(state?.last_success_at ?? "");
	const lastAttempt = Date.parse(state?.last_attempt_at ?? "");

	if (
		state?.last_error &&
		Number.isFinite(lastAttempt) &&
		now - lastAttempt < UPDATE_RETRY_INTERVAL_MS
	) {
		return {
			shouldUpdate: false,
			reason: "retry_later",
		};
	}

	if (!Number.isFinite(lastSuccess)) {
		return {
			shouldUpdate: true,
			reason: "never_updated",
		};
	}

	return {
		shouldUpdate: now - lastSuccess >= UPDATE_INTERVAL_MS,
		reason:
			now - lastSuccess >= UPDATE_INTERVAL_MS
				? "interval_elapsed"
				: "not_due",
	};
}

async function createSetupWindow({
	title,
	heading,
	initialStatus,
}) {
	setupWindow = new BrowserWindow({
		width: 560,
		height: 260,
		resizable: false,
		maximizable: false,
		minimizable: false,
		show: false,
		webPreferences: {
			contextIsolation: true,
			nodeIntegration: false,
		},
	});

	setupWindow.setMenuBarVisibility(false);

	setupWindow.on("close", (event) => {
		if (setupRunning) {
			event.preventDefault();
		}
	});

	setupWindow.on("closed", () => {
		setupWindow = null;
	});

	const html = `
		<!doctype html>
		<html lang="pt-BR">
			<head>
				<meta charset="UTF-8">
				<meta
					name="viewport"
					content="width=device-width, initial-scale=1"
				>
				<title>${title}</title>
				<style>
					:root {
						color-scheme: light dark;
						font-family: system-ui, sans-serif;
					}

					body {
						display: grid;
						min-height: 100vh;
						margin: 0;
						padding: 32px;
						box-sizing: border-box;
						place-items: center;
						text-align: center;
					}

					main {
						width: 100%;
					}

					h1 {
						margin-top: 0;
					}

					p {
						line-height: 1.5;
					}
				</style>
			</head>
			<body>
				<main>
					<h1>${heading}</h1>
					<p id="status">
						${initialStatus}
					</p>
					<p>
						Não feche esta janela.
					</p>
				</main>
			</body>
		</html>
	`;

	const readyToShow = new Promise((resolve) => {
		setupWindow.once("ready-to-show", () => {
			setupWindow?.show();
			resolve();
		});
	});

	await setupWindow.loadURL(
		`data:text/html;charset=UTF-8,${encodeURIComponent(html)}`
	);

	await readyToShow;
}

async function setStatus(message) {
	if (!setupWindow || setupWindow.isDestroyed()) {
		return;
	}

	await setupWindow.webContents.executeJavaScript(
		`document.getElementById("status").textContent = ${JSON.stringify(message)};`
	);
}

function closeSetupWindow() {
	if (!setupWindow || setupWindow.isDestroyed()) {
		setupWindow = null;
		return;
	}

	setupWindow.close();
}

async function loadSetupModules() {
	const [
		{ setupKanji },
		{ setupWords },
		{ setupFurigana },
		databaseModule,
	] = await Promise.all([
		import("../src/setup/setupKanji.js"),
		import("../src/setup/setupWords.js"),
		import("../src/setup/setupFurigana.js"),
		import("../src/db/db.js"),
	]);

	return {
		setupKanji,
		setupWords,
		setupFurigana,
		connectDatabase: databaseModule.default,
		closeDatabase: databaseModule.closeDatabase,
	};
}

async function importDictionaryData() {
	const {
		setupKanji,
		setupWords,
		setupFurigana,
		connectDatabase,
		closeDatabase,
	} = await loadSetupModules();

	try {
		await setStatus(
			"Baixando e importando os dados de kanji..."
		);
		await setupKanji();

		await setStatus(
			"Baixando e importando as palavras..."
		);
		await setupWords();

		await setStatus(
			"Baixando e aplicando as informações de furigana..."
		);
		await setupFurigana({
			onProgress: setStatus,
		});

		await setStatus(
			"Validando a integridade do banco..."
		);
		console.log("Validando a integridade do banco...");

		const database = connectDatabase();

		database.prepare(`
			UPDATE dictionary_update_state
			SET
				last_success_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
				last_attempt_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
				last_error = NULL
			WHERE id = 1
		`).run();

		validateUpdatedDatabase(database);

		console.log("Validação do banco concluída.");
		await setStatus(
			"Banco validado. Finalizando..."
		);
	} finally {
		closeDatabase();
	}
}

function validateUpdatedDatabase(database) {
	const integrityRows = database.pragma("integrity_check");
	const foreignKeyErrors = database.pragma("foreign_key_check");

	if (
		integrityRows.length !== 1 ||
		integrityRows[0].integrity_check !== "ok"
	) {
		throw new Error(
			"O banco atualizado não passou pelo integrity_check."
		);
	}

	if (foreignKeyErrors.length > 0) {
		throw new Error(
			"O banco atualizado possui referências inválidas."
		);
	}

	const counts = database.prepare(`
		SELECT
			(
				SELECT COUNT(*)
				FROM kanjis
				WHERE is_active = 1
			) AS active_kanjis,
			(
				SELECT COUNT(*)
				FROM words
				WHERE is_active = 1
			) AS active_words,
			(
				SELECT COUNT(*)
				FROM words
				WHERE
					is_active = 1 AND
					furigana_json IS NOT NULL
			) AS words_with_furigana
	`).get();

	if (
		counts.active_kanjis <= 0 ||
		counts.active_words <= 0 ||
		counts.words_with_furigana <= 0
	) {
		throw new Error(
			"A atualização terminou sem uma quantidade válida de dados ativos."
		);
	}
}

function createUpdateCopy(databasePath, updateDatabasePath) {
	removeDatabaseFiles(updateDatabasePath);

	const sourceDatabase = new Database(databasePath);

	try {
		sourceDatabase.pragma("wal_checkpoint(TRUNCATE)");
	} finally {
		sourceDatabase.close();
	}

	fs.copyFileSync(databasePath, updateDatabasePath);
}

function replaceDatabase(databasePath, updateDatabasePath) {
	const backupDatabasePath = `${databasePath}.before-update`;

	removeDatabaseFiles(backupDatabasePath);
	fs.rmSync(`${databasePath}-shm`, { force: true });
	fs.rmSync(`${databasePath}-wal`, { force: true });

	fs.renameSync(databasePath, backupDatabasePath);

	try {
		fs.renameSync(updateDatabasePath, databasePath);
		removeDatabaseFiles(updateDatabasePath);
		removeDatabaseFiles(backupDatabasePath);
	} catch (error) {
		if (
			!fs.existsSync(databasePath) &&
			fs.existsSync(backupDatabasePath)
		) {
			fs.renameSync(backupDatabasePath, databasePath);
		}

		throw error;
	}
}

export async function runInitialSetup(databasePath) {
	if (setupRunning) {
		throw new Error(
			"A configuração inicial já está em andamento."
		);
	}

	setupRunning = true;
	process.env.KANJI_CHAIN_DATABASE_PATH = databasePath;

	let setupCompleted = false;

	try {
		await createSetupWindow({
			title: "Configuração inicial do Kanji Chain",
			heading: "Configuração inicial",
			initialStatus: "Preparando o Kanji Chain...",
		});

		removeDatabaseFiles(databasePath);
		await importDictionaryData();
		setupCompleted = true;

		try {
			await setStatus("Configuração concluída.");

			await dialog.showMessageBox(setupWindow, {
				type: "info",
				title: "Kanji Chain",
				message: "Configuração concluída.",
				detail: "O Kanji Chain será aberto agora.",
				buttons: ["Continuar"],
				defaultId: 0,
				noLink: true,
			});
		} catch (interfaceError) {
			console.warn(
				"A configuração foi concluída, mas a mensagem final não pôde ser exibida:"
			);
			console.warn(interfaceError);
		}
	} catch (error) {
		if (!setupCompleted) {
			removeDatabaseFiles(databasePath);
		}

		console.error(
			"Não foi possível concluir a configuração inicial:"
		);
		console.error(error);

		throw error;
	} finally {
		setupRunning = false;
		closeSetupWindow();
	}
}

export async function runScheduledUpdate(databasePath) {
	if (setupRunning) {
		return {
			updated: false,
			reason: "already_running",
		};
	}

	const decision = getUpdateDecision(databasePath);

	if (!decision.shouldUpdate) {
		return {
			updated: false,
			reason: decision.reason,
		};
	}

	setupRunning = true;

	const updateDatabasePath = path.join(
		path.dirname(databasePath),
		"kanji-chain-update.sqlite"
	);

	const originalConfiguredPath =
		process.env.KANJI_CHAIN_DATABASE_PATH;

	try {
		writeUpdateAttempt(databasePath);

		await createSetupWindow({
			title: "Atualização do Kanji Chain",
			heading: "Atualizando dicionários",
			initialStatus: "Preparando uma cópia segura do banco...",
		});

		createUpdateCopy(databasePath, updateDatabasePath);

		process.env.KANJI_CHAIN_DATABASE_PATH =
			updateDatabasePath;

		await importDictionaryData();

		process.env.KANJI_CHAIN_DATABASE_PATH =
			databasePath;

		replaceDatabase(databasePath, updateDatabasePath);

		try {
			await setStatus("Atualização concluída.");
		} catch (interfaceError) {
			console.warn(
				"A atualização foi concluída, mas o status final não pôde ser exibido:"
			);
			console.warn(interfaceError);
		}

		return {
			updated: true,
			reason: decision.reason,
		};
	} catch (error) {
		process.env.KANJI_CHAIN_DATABASE_PATH =
			databasePath;

		removeDatabaseFiles(updateDatabasePath);

		try {
			writeUpdateFailure(databasePath, error);
		} catch (stateError) {
			console.error(
				"Não foi possível registrar a falha da atualização:"
			);
			console.error(stateError);
		}

		console.error(
			"Não foi possível atualizar os dicionários. O banco anterior será mantido:"
		);
		console.error(error);

		return {
			updated: false,
			reason: "failed",
			error,
		};
	} finally {
		if (originalConfiguredPath === undefined) {
			delete process.env.KANJI_CHAIN_DATABASE_PATH;
		} else {
			process.env.KANJI_CHAIN_DATABASE_PATH =
				originalConfiguredPath;
		}

		setupRunning = false;
		closeSetupWindow();
	}
}
