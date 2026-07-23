import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

import mainRouter from "./routes/main.js";
import connectDatabase, { closeDatabase } from "./db/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const KANJIVG_BASE_URL = "https://raw.githubusercontent.com/KanjiVG/kanjivg/master/kanji";
const KANJIVG_CACHE_SECONDS = 30 * 24 * 60 * 60;
const KANJIVG_REQUEST_TIMEOUT_MS = 15000;

dotenv.config();

const app = express();

let db = null;
let httpServer = null;
let serverUrl = null;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "..", "public")));

app.get("/", (req, res) => {
	res.redirect("/kanji");
});

app.get("/stroke-order/:kanji", async (req, res) => {
	const characters = Array.from(String(req.params.kanji ?? "").trim());

	if (characters.length !== 1) {
		res.setHeader("Cache-Control", "no-store");
		res.sendStatus(400);
		return;
	}

	if (!db) {
		res.setHeader("Cache-Control", "no-store");
		res.sendStatus(503);
		return;
	}

	const kanji = characters[0];
	const kanjiData = db.prepare(`
		SELECT
			unicode
		FROM
			kanjis
		WHERE
			kanji = @kanji
		LIMIT 1
	`).get({ kanji });

	if (!kanjiData) {
		res.setHeader("Cache-Control", "no-store");
		res.sendStatus(404);
		return;
	}

	const unicode = normalizeKanjiVgUnicode(kanjiData.unicode);

	if (!unicode) {
		res.setHeader("Cache-Control", "no-store");
		res.sendStatus(500);
		return;
	}

	const controller = new AbortController();
	const timeout = setTimeout(() => {
		controller.abort();
	}, KANJIVG_REQUEST_TIMEOUT_MS);

	try {
		const svgResponse = await fetch(
			`${KANJIVG_BASE_URL}/${unicode}.svg`,
			{
				headers: {
					Accept: "image/svg+xml,text/plain;q=0.9,*/*;q=0.8",
					"User-Agent": "Kanji-Chain",
				},
				signal: controller.signal,
			}
		);

		if (svgResponse.status === 404) {
			res.setHeader("Cache-Control", "no-store");
			res.sendStatus(404);
			return;
		}

		if (!svgResponse.ok) {
			res.setHeader("Cache-Control", "no-store");
			res.sendStatus(502);
			return;
		}

		const svg = await svgResponse.text();

		if (!/<svg\b/i.test(svg)) {
			res.setHeader("Cache-Control", "no-store");
			res.sendStatus(502);
			return;
		}

		res.set({
			"Content-Type": "image/svg+xml; charset=utf-8",
			"Cache-Control": `public, max-age=${KANJIVG_CACHE_SECONDS}`,
			"X-Content-Type-Options": "nosniff",
			"X-KanjiVG-Unicode": unicode,
		});
		res.send(svg);
	} catch (error) {
		res.setHeader("Cache-Control", "no-store");

		if (error?.name === "AbortError") {
			res.sendStatus(504);
			return;
		}

		console.error(`Não foi possível obter o SVG do kanji ${kanji}:`);
		console.error(error);

		res.sendStatus(502);
	} finally {
		clearTimeout(timeout);
	}
});

app.use(mainRouter);

function normalizeKanjiVgUnicode(value) {
	const normalized = String(value ?? "")
		.trim()
		.replace(/^U\+/i, "")
		.replace(/^0x/i, "")
		.toLowerCase();

	if (!/^[0-9a-f]{4,6}$/.test(normalized)) {
		return null;
	}

	const codePoint = Number.parseInt(normalized, 16);

	if (
		!Number.isInteger(codePoint) ||
		codePoint < 0 ||
		codePoint > 0x10ffff
	) {
		return null;
	}

	return codePoint
		.toString(16)
		.toLowerCase()
		.padStart(5, "0");
}

export function startServer({
	host = "127.0.0.1",
	port = 0,
} = {}) {
	if (httpServer) {
		return Promise.resolve({
			server: httpServer,
			url: serverUrl,
		});
	}

	db = connectDatabase();

	return new Promise((resolve, reject) => {
		const server = app.listen(port, host);

		const handleError = (error) => {
			server.off("listening", handleListening);
			closeDatabase();
			db = null;
			reject(error);
		};

		const handleListening = () => {
			server.off("error", handleError);

			const address = server.address();

			if (!address || typeof address === "string") {
				server.close();
				closeDatabase();
				db = null;
				reject(new Error("Não foi possível determinar a porta do servidor."));
				return;
			}

			httpServer = server;
			serverUrl = `http://${host}:${address.port}`;

			console.log(`Server running on ${serverUrl}`);

			resolve({
				server: httpServer,
				url: serverUrl,
			});
		};

		server.once("error", handleError);
		server.once("listening", handleListening);
	});
}

export function stopServer() {
	return new Promise((resolve, reject) => {
		if (!httpServer) {
			closeDatabase();
			db = null;
			resolve();
			return;
		}

		const server = httpServer;

		httpServer = null;
		serverUrl = null;

		server.close((error) => {
			closeDatabase();
			db = null;

			if (error) {
				reject(error);
				return;
			}

			resolve();
		});
	});
}

async function startStandaloneServer() {
	const configuredPort = Number(process.env.PORT);
	const port = Number.isInteger(configuredPort) && configuredPort > 0
		? configuredPort
		: 3000;

	await startServer({
		host: "127.0.0.1",
		port,
	});
}

const isExecutedDirectly =
	process.argv[1] &&
	path.resolve(process.argv[1]) === __filename;

if (isExecutedDirectly) {
	startStandaloneServer().catch((error) => {
		console.error("Não foi possível iniciar o servidor:");
		console.error(error);
		process.exitCode = 1;
	});
}
