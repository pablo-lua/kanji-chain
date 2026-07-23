import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

/**
 * @type {import("better-sqlite3").Database | null}
 */
let db = null;
let openedDatabasePath = null;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function initializeDatabaseSchema(database) {
	const schemaPath = path.join(__dirname, "schema.sql");
	const schema = fs.readFileSync(schemaPath, "utf8");

	database.exec(schema);
}

export function getDatabasePath() {
	const configuredPath =
		process.env.KANJI_CHAIN_DATABASE_PATH?.trim();

	if (configuredPath) {
		return path.resolve(configuredPath);
	}

	return path.join(
		__dirname,
		"../data/kanji-chain.sqlite"
	);
}

export default function connectDatabase() {
	const requestedDatabasePath = getDatabasePath();

	if (db) {
		if (openedDatabasePath !== requestedDatabasePath) {
			throw new Error(
				"Tentativa de trocar o banco SQLite sem fechar a conexão atual."
			);
		}

		return db;
	}

	const dataDir = path.dirname(requestedDatabasePath);

	fs.mkdirSync(dataDir, {
		recursive: true,
	});

	db = new Database(requestedDatabasePath);
	openedDatabasePath = requestedDatabasePath;

	db.pragma("journal_mode = WAL");
	db.pragma("foreign_keys = ON");

	initializeDatabaseSchema(db);

	console.log(
		`Connected to SQLite database: ${requestedDatabasePath}`
	);

	return db;
}

export function getDatabase() {
	return connectDatabase();
}

export function closeDatabase() {
	if (!db) {
		return;
	}

	try {
		db.pragma("wal_checkpoint(TRUNCATE)");
	} catch (error) {
		console.warn(
			"Não foi possível finalizar o WAL antes de fechar o SQLite:"
		);
		console.warn(error);
	}

	db.close();
	db = null;
	openedDatabasePath = null;

	console.log("SQLite database closed.");
}
