import { app } from "electron";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

if (process.platform === "linux") {
	app.setDesktopName("kanji-chain.desktop");
}

if (process.platform === "win32") {
	app.setAppUserModelId(
		"com.squirrel.KanjiChain.KanjiChain"
	);

	const isSquirrelStartup =
		require("electron-squirrel-startup");

	if (isSquirrelStartup) {
		app.quit();
	} else {
		await import("./main.js");
	}
} else {
	await import("./main.js");
}
