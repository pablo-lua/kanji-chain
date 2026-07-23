import fs from "fs";

export async function downloadFile(url, outputPath) {
	const response = await fetch(url, {
		headers: {
			"User-Agent": "kanji-chain",
		},
	});

	if (!response.ok) {
		throw new Error(
			`Falha ao baixar arquivo: ${response.status} ${response.statusText}`
		);
	}

	const buffer = Buffer.from(await response.arrayBuffer());

	fs.writeFileSync(outputPath, buffer);

	return outputPath;
}

export async function fetchJson(url) {
	const response = await fetch(url, {
		headers: {
			Accept: "application/vnd.github+json",
			"User-Agent": "kanji-chain",
		},
	});

	if (!response.ok) {
		throw new Error(
			`Falha ao buscar JSON: ${response.status} ${response.statusText}`
		);
	}

	return response.json();
}
