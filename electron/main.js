import { app, BrowserWindow, dialog } from "electron";
import fs from "fs";
import path from "path";

import {
	runInitialSetup,
	runScheduledUpdate,
} from "./setup.js";

app.setName("Kanji Chain");

let mainWindow = null;
let stopServer = null;
let shutdownStarted = false;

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
		mainWindow?.show();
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
