import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

import mainRouter from "./routes/main.js";
import connectDatabase, { closeDatabase } from "./db/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();

const app = express();

let httpServer = null;
let serverUrl = null;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "..", "public")));

app.get("/", (req, res) => {
	res.redirect("/kanji");
});

app.use(mainRouter);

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

	connectDatabase();

	return new Promise((resolve, reject) => {
		const server = app.listen(port, host);

		const handleError = (error) => {
			server.off("listening", handleListening);
			closeDatabase();
			reject(error);
		};

		const handleListening = () => {
			server.off("error", handleError);

			const address = server.address();

			if (!address || typeof address === "string") {
				server.close();
				closeDatabase();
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
			resolve();
			return;
		}

		const server = httpServer;

		httpServer = null;
		serverUrl = null;

		server.close((error) => {
			closeDatabase();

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
