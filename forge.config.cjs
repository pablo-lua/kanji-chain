const path = require("node:path");

const packageName = "kanji-chain";
const productName = "Kanji Chain";

const iconBasePath = path.join(
	__dirname,
	"assets",
	"icon"
);

const linuxIconPath = path.join(
	__dirname,
	"assets",
	"icon.png"
);

const windowsIconPath = path.join(
	__dirname,
	"assets",
	"icon.ico"
);

const macIconPath = path.join(
	__dirname,
	"assets",
	"icon.icns"
);

const postinstPath = path.join(
	__dirname,
	"electron",
	"debian",
	"main",
	"postinst"
);

module.exports = {
	outDir: path.join(__dirname, "out"),

	packagerConfig: {
		asar: true,

		// Nome exibido no macOS e nos metadados do aplicativo.
		name: productName,

		// Nome do executável, sem espaços.
		executableName: packageName,

		// O Electron Packager escolhe automaticamente:
		// icon.ico no Windows e icon.icns no macOS.
		icon: iconBasePath,

		appBundleId: "com.pabloluanreinhardt.kanjichain",
		appCategoryType: "public.app-category.education",
		appCopyright:
			"Copyright © 2026 Pablo Luan Reinhardt",

		ignore: [
			/[\\/]src[\\/]data(?:[\\/]|$)/,
			/[\\/]out(?:[\\/]|$)/,
			/[\\/]electron[\\/]build(?:[\\/]|$)/,
			/[\\/]electron[\\/]debian(?:[\\/]|$)/,
		],
	},

	plugins: [
		{
			name: "@electron-forge/plugin-auto-unpack-natives",
			config: {},
		},
	],

	makers: [
		{
			name: "@electron-forge/maker-deb",
			platforms: ["linux"],
			config: {
				options: {
					name: packageName,
					productName,
					genericName: "Estudo de kanji",
					description:
						"Aplicativo local para estudar kanji por meio de correntes formadas por palavras japonesas.",
					productDescription:
						"Aplicativo local para estudar kanji por meio de correntes formadas por palavras japonesas.",
					maintainer: "Pablo Luan Reinhardt",
					categories: ["Education"],
					section: "education",
					priority: "optional",
					bin: packageName,
					icon: linuxIconPath,
					scripts: {
						postinst: postinstPath,
					},
				},
			},
		},
		{
			name: "@electron-forge/maker-squirrel",
			platforms: ["win32"],
			config: {
				name: "KanjiChain",
				authors: "Pablo Luan Reinhardt",
				description:
					"Aplicativo local para estudar kanji por meio de correntes formadas por palavras japonesas.",
				setupExe: "Kanji-Chain-Installer.exe",
				setupIcon: windowsIconPath,
				noMsi: true,
			},
		},
		{
			name: "@electron-forge/maker-dmg",
			platforms: ["darwin"],
			config: (arch) => ({
				name: `${productName}-${arch}`,
				icon: macIconPath,
				format: "UDZO",
				overwrite: true,
			}),
		},
	],
};
