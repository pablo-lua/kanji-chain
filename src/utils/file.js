import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import AdmZip from "adm-zip";

export function findFileRecursive(dirPath, fileNamePattern) {
	const entries = fs.readdirSync(dirPath, { withFileTypes: true });

	for (const entry of entries) {
		const fullPath = path.join(dirPath, entry.name);

		if (entry.isDirectory()) {
			const found = findFileRecursive(fullPath, fileNamePattern);

			if (found) {
				return found;
			}
		}

		if (entry.isFile() && fileNamePattern.test(entry.name)) {
			return fullPath;
		}
	}

	return null;
}

export function unzipFile(zipPath, outputDir) {
	ensureDir(outputDir);

	const zip = new AdmZip(zipPath);

	zip.extractAllTo(outputDir, true);
}

export function ensureDir(dirPath) {
	fs.mkdirSync(dirPath, { recursive: true });
}