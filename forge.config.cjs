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
		name: packageName,
		executableName: packageName,
		icon: iconBasePath,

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
	],
};
