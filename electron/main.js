import {
	app,
	BrowserWindow,
	dialog,
	shell,
} from "electron";
import fs from "fs";
import path from "path";

import {
	runInitialSetup,
	runScheduledUpdate,
} from "./setup.js";

app.setName("Kanji Chain");

const LATEST_RELEASE_API_URL =
	"https://api.github.com/repos/pablo-lua/kanji-chain/releases/latest";

const LATEST_RELEASE_PAGE_URL =
	"https://github.com/pablo-lua/kanji-chain/releases/latest";

const VERSION_CHECK_TIMEOUT_MS = 8000;

let mainWindow = null;
let stopServer = null;
let shutdownStarted = false;
let versionCheckStarted = false;

function getDatabasePath() {
	return path.join(
		app.getPath("userData"),
		"data",
		"kanji-chain.sqlite"
	);
}

function getIconPath() {
	return path.join(
		app.getAppPath(),
		"assets",
		"icon.png"
	);
}

function parseVersion(version) {
	const match = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(
		String(version).trim()
	);

	if (!match) {
		return null;
	}

	return match
		.slice(1, 4)
		.map((part) => Number.parseInt(part, 10));
}

function isNewerVersion(candidateVersion, currentVersion) {
	const candidate = parseVersion(candidateVersion);
	const current = parseVersion(currentVersion);

	if (!candidate || !current) {
		return false;
	}

	for (let index = 0; index < 3; index += 1) {
		if (candidate[index] > current[index]) {
			return true;
		}

		if (candidate[index] < current[index]) {
			return false;
		}
	}

	return false;
}

async function getLatestReleaseVersion() {
	const controller = new AbortController();

	const timeout = setTimeout(() => {
		controller.abort();
	}, VERSION_CHECK_TIMEOUT_MS);

	try {
		const response = await fetch(
			LATEST_RELEASE_API_URL,
			{
				headers: {
					Accept: "application/vnd.github+json",
					"User-Agent": `Kanji-Chain/${app.getVersion()}`,
					"X-GitHub-Api-Version": "2026-03-10",
				},
				signal: controller.signal,
			}
		);

		if (response.status === 404) {
			return null;
		}

		if (!response.ok) {
			throw new Error(
				`GitHub respondeu com HTTP ${response.status}.`
			);
		}

		const release = await response.json();

		if (typeof release.tag_name !== "string") {
			throw new Error(
				"A resposta do GitHub não contém uma versão válida."
			);
		}

		return release.tag_name;
	} finally {
		clearTimeout(timeout);
	}
}

async function checkForNewVersion(parentWindow) {
	if (versionCheckStarted) {
		return;
	}

	versionCheckStarted = true;

	const currentVersion = app.getVersion();

	try {
		const latestVersion =
			await getLatestReleaseVersion();

		if (!latestVersion) {
			console.log(
				"Nenhuma release publicada foi encontrada para verificar a versão."
			);
			return;
		}

		console.log(
			`Verificação de versão: instalada ${currentVersion}; disponível ${latestVersion}.`
		);

		if (
			!isNewerVersion(
				latestVersion,
				currentVersion
			)
		) {
			return;
		}

		if (
			!parentWindow ||
			parentWindow.isDestroyed()
		) {
			return;
		}

		const result = await dialog.showMessageBox(
			parentWindow,
			{
				type: "info",
				title: "Atualização disponível",
				message:
					`Uma nova versão do Kanji Chain está disponível: ${latestVersion}.`,
				detail:
					`Você está usando a versão ${currentVersion}. Abra a página da release para baixar a atualização correspondente ao seu sistema.`,
				buttons: [
					"Atualizar agora",
					"Depois",
				],
				defaultId: 0,
				cancelId: 1,
				noLink: true,
			}
		);

		if (result.response === 0) {
			await shell.openExternal(
				LATEST_RELEASE_PAGE_URL
			);
		}
	} catch (error) {
		console.warn(
			"Não foi possível verificar se há uma nova versão do Kanji Chain:"
		);
		console.warn(error);
	}
}

async function createMainWindow() {
	const databasePath = getDatabasePath();

	if (!fs.existsSync(databasePath)) {
		await runInitialSetup(databasePath);
	} else {
		await runScheduledUpdate(databasePath);
	}

	process.env.KANJI_CHAIN_DATABASE_PATH = databasePath;

	const serverModule = await import("../src/server.js");
	const { url } = await serverModule.startServer();

	stopServer = serverModule.stopServer;

	mainWindow = new BrowserWindow({
		width: 1280,
		height: 800,
		minWidth: 900,
		minHeight: 600,
		show: false,
		icon: getIconPath(),
		webPreferences: {
			contextIsolation: true,
			nodeIntegration: false,
		},
	});

	mainWindow.webContents.on(
		"before-input-event",
		(event, input) => {
			const key = input.key.toLowerCase();

			const isReload =
				input.type === "keyDown" &&
				(
					key === "f5" ||
					((input.control || input.meta) && key === "r")
				);

			if (!isReload) {
				return;
			}

			event.preventDefault();
			mainWindow?.webContents.reload();
		}
	);

	mainWindow.once("ready-to-show", () => {
		const window = mainWindow;

		window?.show();

		if (window) {
			void checkForNewVersion(window);
		}
	});

	mainWindow.on("closed", () => {
		mainWindow = null;
	});

	await mainWindow.loadURL(url);
}

async function closeApplication() {
	if (shutdownStarted) {
		return;
	}

	shutdownStarted = true;

	try {
		if (stopServer) {
			await stopServer();
		}
	} catch (error) {
		console.error("Não foi possível encerrar o servidor:");
		console.error(error);
	}

	app.quit();
}

app.whenReady().then(async () => {
	try {
		await createMainWindow();
	} catch (error) {
		console.error("Não foi possível iniciar o Kanji Chain:");
		console.error(error);

		dialog.showErrorBox(
			"Erro ao iniciar o Kanji Chain",
			error instanceof Error
				? error.message
				: String(error)
		);

		await closeApplication();
	}

	app.on("activate", async () => {
		if (
			BrowserWindow.getAllWindows().length === 0 &&
			!shutdownStarted
		) {
			try {
				await createMainWindow();
			} catch (error) {
				console.error(
					"Não foi possível reabrir o Kanji Chain:"
				);
				console.error(error);

				dialog.showErrorBox(
					"Erro ao abrir o Kanji Chain",
					error instanceof Error
						? error.message
						: String(error)
				);

				await closeApplication();
			}
		}
	});
});

app.on("window-all-closed", () => {
	if (process.platform !== "darwin") {
		app.quit();
	}
});

app.on("before-quit", (event) => {
	if (shutdownStarted) {
		return;
	}

	event.preventDefault();
	void closeApplication();
});
