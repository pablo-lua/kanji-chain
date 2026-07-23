let elements;
let activeKanjiStrokeOrderTooltip = null;

const RATING_LABELS = {
	terrible: "Péssimo",
	bad: "Ruim",
	good: "Bom",
	excellent: "Excelente",
};

const RATING_COLORS = {
	terrible: "#d92d43",
	bad: "#df7b25",
	good: "#82a820",
	excellent: "#1f8f5f",
};

const SESSION_LABELS = {
	daily: ["今日の漢字", "Treino diário", "Avalie cada kanji para liberar o próximo item da corrente."],
	extra: ["追加練習", "Sessão extra", "Mais uma corrente sem misturar o próximo kanji antes da hora."],
	review: ["復習", "Sessão de revisão", "Revise itens já vistos e avance somente depois de marcar seu entendimento."],
	previous: ["履歴", "Sessão anterior", "Reveja uma corrente antiga, um kanji por vez."],
	explore: ["探索", "Exploração livre", "Veja a corrente de um kanji escolhido manualmente, sem iniciar o treino diário."],
};

const POS_LABELS = {
	adj: "adjetivo",
	"adj-f": "atributivo",
	"adj-i": "adjetivo い",
	"adj-ix": "adjetivo い irregular",
	"adj-na": "adjetivo な",
	"adj-no": "adjetivo の",
	"adj-pn": "pré-nominal",

	adv: "advérbio",
	aux: "auxiliar",
	conj: "conjunção",
	ctr: "contador",
	exp: "expressão",
	int: "interjeição",

	n: "substantivo",
	"n-adv": "substantivo adverbial",
	"n-pref": "substantivo-prefixo",
	"n-suf": "substantivo-sufixo",

	pn: "pronome",
	pref: "prefixo",
	suf: "sufixo",
	unc: "classe incerta",

	v1: "verbo ichidan",

	v5b: "verbo godan・ぶ",
	v5g: "verbo godan・ぐ",
	v5k: "verbo godan・く",
	v5m: "verbo godan・む",
	v5n: "verbo godan・ぬ",
	v5r: "verbo godan・る",
	v5s: "verbo godan・す",
	v5t: "verbo godan・つ",
	v5u: "verbo godan・う",

	vi: "verbo intransitivo",
	vs: "verbo する",
	"vs-s": "verbo する especial",
	vt: "verbo transitivo",
};

const FORM_TAG_LABELS = {
	ateji: "ateji — kanji usado principalmente pelo som",
	gikun: "gikun ou jukujikun — leitura especial",
	iK: "uso irregular de kanji",
	ik: "uso irregular de kana",
	io: "okurigana irregular",
	oK: "escrita com kanji antiga ou obsoleta",
	ok: "escrita em kana antiga ou obsoleta",
	rK: "forma com kanji raramente usada",
	rk: "forma em kana raramente usada",
	sK: "forma com kanji mantida apenas para pesquisa",
	sk: "forma em kana mantida apenas para pesquisa",
};

const MISC_LABELS = {
	abbr: "abreviação",
	arch: "arcaico",
	char: "personagem",
	chn: "linguagem infantil",
	col: "coloquial",
	company: "nome de empresa",
	creat: "criatura",
	dated: "termo datado",
	dei: "divindade",
	derog: "depreciativo ou pejorativo",
	doc: "documento",
	euph: "eufemismo",
	ev: "evento",
	fam: "linguagem familiar",
	fem: "termo ou linguagem feminina",
	fict: "ficção",
	form: "termo formal ou literário",
	given: "nome próprio",
	group: "grupo",
	hist: "termo histórico",
	hon: "linguagem honorífica ou respeitosa (sonkeigo)",
	hum: "linguagem humilde (kenjougo)",
	id: "expressão idiomática",
	joc: "humorístico",
	leg: "lenda",
	"m-sl": "gíria de mangá",
	male: "termo ou linguagem masculina",
	myth: "mitologia",
	"net-sl": "gíria da internet",
	obj: "objeto",
	obs: "obsoleto",
	"on-mim": "onomatopeia ou palavra mimética",
	organization: "nome de organização",
	person: "nome completo de uma pessoa específica",
	place: "nome de lugar",
	poet: "poético",
	pol: "linguagem polida (teineigo)",
	product: "nome de produto",
	proverb: "provérbio",
	quote: "citação",
	rare: "raro",
	relig: "religião",
	sens: "conteúdo sensível",
	serv: "serviço",
	ship: "nome de embarcação",
	sl: "gíria",
	surname: "sobrenome",
	uk: "normalmente escrito apenas em kana",
	unclass: "nome não classificado",
	vulg: "vulgar",
	work: "nome de obra artística, literária ou musical",
	yoji: "yojijukugo — expressão de quatro kanji",
};

const DEFAULT_SESSION_KANJI_LIMIT = 5;
const DEFAULT_SESSION_WORD_LIMIT = 6;


const state = {
	mode: null,
	currentIndex: -1,
	viewingIndex: -1,
	selectedRating: null,
	queue: [],
	kanjiData: {},
	chain: [],
	startedToday: false,
	hasActiveSession: false,
	sessionId: null,
	isLoading: false,
	isSubmittingRating: false,
	expectedWords: DEFAULT_SESSION_KANJI_LIMIT * DEFAULT_SESSION_WORD_LIMIT,
	sessionLimit: DEFAULT_SESSION_KANJI_LIMIT,
	wordLimit: DEFAULT_SESSION_WORD_LIMIT,
	rawResponse: null,
	isPostSessionReview: false,
};

document.addEventListener("DOMContentLoaded", async () => {
	elements = {
		startPanel: document.querySelector("#startPanel"),
		trainingPanel: document.querySelector("#trainingPanel"),
		startDailyButton: document.querySelector("#startDailyButton"),
		startExtraButton: document.querySelector("#startExtraButton"),
		startReviewButton: document.querySelector("#startReviewButton"),
		dailyStudyEstimate: document.querySelector("#dailyStudyEstimate"),
		reviewPreviousButton: document.querySelector("#reviewPreviousButton"),
		kanjiInput: document.querySelector("#kanjiInput"),
		searchKanjiButton: document.querySelector("#searchKanjiButton"),
		heroEyebrow: document.querySelector("#heroEyebrow"),
		heroTitle: document.querySelector("#heroTitle"),
		heroText: document.querySelector("#heroText"),
		sessionModeLabel: document.querySelector("#sessionModeLabel"),
		stepCounter: document.querySelector("#stepCounter"),
		currentTitle: document.querySelector("#currentTitle"),
		kanjiDisplay: document.querySelector("#kanjiDisplay"),
		kanjiMeaning: document.querySelector("#kanjiMeaning"),
		kanjiReadings: document.querySelector("#kanjiReadings"),
		kanjiFrequency: document.querySelector("#kanjiFrequency"),
		wordList: document.querySelector("#wordList"),
		chainList: document.querySelector("#chainList"),
		reasonList: document.querySelector("#reasonList"),
		ratingPanelWrapper: document.querySelector(".rating-panel-wrapper"),
		ratingPanel: document.querySelector("#ratingPanel"),
		ratingKicker: document.querySelector(".rating-kicker"),
		ratingTitle: document.querySelector(".rating-title-row h4"),
		ratingActions: document.querySelector("#ratingActions"),
		selectedRatingText: document.querySelector("#selectedRatingText"),
		nextKanjiButton: document.querySelector("#nextKanjiButton"),
	};

	elements.dailyStartCard = elements.startDailyButton?.closest(".start-card");
	elements.extraStartCard = elements.startExtraButton?.closest(".start-card");
	elements.reasonFieldset = elements.reasonList?.closest("fieldset");
	elements.reasonFieldset?.classList.add("reason-fieldset");

	const currentStudyConfig = window.KanjiChainFront?.getStudyConfig?.();

	if (currentStudyConfig) {
		state.expectedWords = currentStudyConfig.kanjis * currentStudyConfig.words;
	}

	initializeWordDetailTooltips();

	document.addEventListener("copy", (event) => {
		const selection = window.getSelection();

		if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
			return;
		}

		const range = selection.getRangeAt(0);
		const wordElements = document.querySelectorAll(".word-furigana[data-copy-text]");
		let selectedWord = null;

		for (const wordElement of wordElements) {
			if (!range.intersectsNode(wordElement)) {
				continue;
			}

			if (selectedWord) {
				return;
			}

			selectedWord = wordElement;
		}

		if (!selectedWord) {
			return;
		}

		const wordMain = selectedWord.closest(".word-main");
		const startElement = range.startContainer.nodeType === Node.ELEMENT_NODE
			? range.startContainer
			: range.startContainer.parentElement;
		const endElement = range.endContainer.nodeType === Node.ELEMENT_NODE
			? range.endContainer
			: range.endContainer.parentElement;

		if (!wordMain?.contains(startElement) || !wordMain.contains(endElement)) {
			return;
		}

		event.preventDefault();
		event.clipboardData?.setData("text/plain", selectedWord.dataset.copyText);
	});

	document.addEventListener("click", (event) => {
		const kanjiElement = event.target.closest(".kanji");

		if (kanjiElement) {
			event.preventDefault();
			showKanjiStrokeOrderTooltip(kanjiElement);
			return;
		}

		const chainNode = event.target.closest("button.chain-node");

		if (chainNode) {
			renderChainSelectionWithoutScroll(chainNode.dataset.chainIndex);
		}
	});

	document.addEventListener("keydown", (event) => {
		if (event.key !== "Enter" && event.key !== " ") {
			return;
		}

		const kanjiElement = event.target.closest(".kanji");

		if (kanjiElement) {
			event.preventDefault();
			showKanjiStrokeOrderTooltip(kanjiElement);
			return;
		}

		const chainNode = event.target.closest("button.chain-node");

		if (chainNode) {
			event.preventDefault();
			renderChainSelectionWithoutScroll(chainNode.dataset.chainIndex);
		}
	});

	elements.ratingActions.addEventListener("click", (event) => {
		const button = event.target.closest(".rating-button");

		if (button) {
			selectRating(button.dataset.rating);
		}
	});

	elements.nextKanjiButton.addEventListener("click", handleNextKanjiAction);

	document.addEventListener("app:study-config-changed", (event) => {
		const expectedWords = Number(event.detail?.expectedWords);

		if (Number.isInteger(expectedWords) && expectedWords > 0) {
			state.expectedWords = expectedWords;
			renderDailyStudyEstimate();
		}
	});

	elements.startDailyButton.addEventListener("click", () => {
		startSession("daily", elements.startDailyButton);
	});
	elements.startExtraButton.addEventListener("click", () => {
		startSession("extra", elements.startExtraButton);
	});

	elements.searchKanjiButton.addEventListener("click", () => {
		const char = elements.kanjiInput.value.trim().slice(0, 1);

		if (char) {
			exploreKanji(char, elements.searchKanjiButton);
		} else {
			elements.kanjiInput.focus();
		}
	});

	elements.kanjiInput.addEventListener("keydown", (event) => {
		if (event.key === "Enter") {
			event.preventDefault();
			elements.searchKanjiButton.click();
		}
	});

	elements.trainingPanel.classList.add("is-hidden");
	elements.startPanel.classList.remove("is-hidden");
	renderDailyStudyEstimate();
	setLoadingState(
		true,
		elements.startDailyButton,
		"Verificando hoje..."
	);

	try {
		await refreshSessionStatus();
	} catch (error) {
		showStartError(error);
	} finally {
		setLoadingState(false);
	}
});

async function getSessionData(mode) {
	return requestChainData({
		mode,
		kanji: null,
	});
}

async function getExploreData(char) {
	return requestChainData({
		mode: "explore",
		kanji: char,
	});
}

async function requestSessionStatus() {
	const response = await fetch("/kanji/active", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
		},
		credentials: "same-origin",
		body: JSON.stringify({}),
	});

	const payload = await response.json();

	if (!response.ok || payload?.error) {
		throw new Error(payload?.msg || "Não foi possível verificar o estado das sessões.");
	}

	return payload;
}

async function refreshSessionStatus() {
	const payload = await requestSessionStatus();

	state.hasActiveSession = Boolean(payload.session);
	state.startedToday = Boolean(payload.completed_today);

	return payload;
}

function notifyDailyStatusChanged() {
	document.dispatchEvent(new CustomEvent("kanji:daily-status-changed"));
}

async function abandonActiveSession() {
	const response = await fetch("/kanji/abandon", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
		},
		credentials: "same-origin",
		body: JSON.stringify({}),
	});

	const payload = await response.json();

	if (!response.ok || payload?.error) {
		throw new Error(payload?.msg || "Não foi possível abandonar a sessão ativa.");
	}

	state.hasActiveSession = false;
	state.sessionId = null;
	notifyDailyStatusChanged();

	return payload;
}

async function submitRating(sessionId, kanjiId, rating) {
	const response = await fetch("/kanji/rating", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
		},
		credentials: "same-origin",
		body: JSON.stringify({
			session: sessionId,
			kanji_id: kanjiId,
			nota: rating,
		}),
	});

	const payload = await response.json();

	if (!response.ok || payload?.error) {
		throw new Error(payload?.msg || "Não foi possível registrar a nota.");
	}

	return payload;
}

async function requestChainData(options) {
	const body = {};

	if (options.kanji) {
		body.kanji = options.kanji;
	}

	const response = await fetch("/kanji/chain", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
		},
		credentials: "same-origin",
		body: JSON.stringify(body),
	});

	let payload;

	try {
		payload = await response.json();
	} catch (error) {
		throw new Error("O backend respondeu, mas não retornou JSON válido.");
	}

	if (!response.ok || payload?.error) {
		throw new Error(payload?.msg || payload?.message || payload?.errorMessage || "Não foi possível carregar a corrente.");
	}

	return normalizeSessionResponse(payload, options);
}

function normalizeSessionResponse(payload, options = {}) {
	const rawKanjis = Array.isArray(payload?.kanjis)
		? payload.kanjis
		: Array.isArray(payload?.chain)
			? payload.chain
			: [];

	if (!rawKanjis.length) {
		throw new Error("A corrente veio vazia.");
	}

	if (payload?.config) {
		applyStudyConfig(payload);
	}

	const normalizedKanjis = rawKanjis.map((rawKanji, index) => normalizeKanjiData(rawKanji, index));

	inferKanjiSources(normalizedKanjis);

	const queue = normalizedKanjis.map((kanji) => kanji.char);
	const kanjiData = {};

	for (const kanji of normalizedKanjis) {
		kanjiData[kanji.char] = kanji;
	}

	return {
		queue,
		kanjiData,
		kanjis: normalizedKanjis,
		sessionId: normalizeNumber(payload?.session),
		rawResponse: payload,
		mode: options.mode,
	};
}

function normalizeKanjiData(rawKanji, index) {
	const char = String(rawKanji.kanji ?? rawKanji.char ?? rawKanji.literal ?? "").trim();
	const meanings = cleanStringArray(parseJsonField(rawKanji.meanings_json ?? rawKanji.meanings));
	const onReadings = cleanStringArray(parseJsonField(rawKanji.on_readings_json ?? rawKanji.onReadings));
	const kunReadings = cleanStringArray(parseJsonField(rawKanji.kun_readings_json ?? rawKanji.kunReadings));
	const nanori = cleanStringArray(parseJsonField(rawKanji.nanori_json ?? rawKanji.nanori));
	const radicals = normalizeRadicals(parseJsonField(rawKanji.radicals_json ?? rawKanji.radicals));
	const rawWords = Array.isArray(rawKanji.words) ? rawKanji.words : [];

	const data = {
		id: rawKanji.id ?? null,
		char,
		index,
		position: normalizeNumber(rawKanji.position) ?? index,
		rating: Object.hasOwn(RATING_LABELS, rawKanji.rating) ? rawKanji.rating : null,
		isNew: Boolean(Number(rawKanji.is_new ?? rawKanji.isNew ?? 0)),
		meaning: meanings.length ? meanings.join(", ") : "Sem significado carregado.",
		meanings,
		onReadings,
		kunReadings,
		nanori,
		radicals,
		strokeCount: normalizeNumber(rawKanji.stroke_count ?? rawKanji.strokeCount),
		frequencyRank: normalizeNumber(rawKanji.frequency_rank ?? rawKanji.frequencyRank ?? rawKanji.frequency),
		grade: normalizeNumber(rawKanji.grade),
		jlptOldLevel: normalizeNumber(rawKanji.jlpt_old_level ?? rawKanji.jlptOldLevel),
		score: normalizeNumber(rawKanji.score),
		unicode: rawKanji.unicode ?? null,
		sourceChar: rawKanji.sourceChar ?? rawKanji.source_kanji ?? null,
		sourceWordId: rawKanji.sourceWordId ?? rawKanji.source_word_id ?? null,
		sourceWord: null,
		reasons: [],
		words: [],
	};

	data.words = rawWords.map((word, wordIndex) => normalizeWordData(word, data.char, wordIndex));
	data.wordSummary = buildWordSummary(data.words);

	return data;
}

function normalizeWordData(rawWord, currentKanji, index) {
	const meanings = parseJsonField(rawWord.meanings_json ?? rawWord.meanings);
	const partOfSpeech = cleanStringArray(parseJsonField(rawWord.part_of_speech_json ?? rawWord.partOfSpeech));
	const furigana = normalizeFurigana(parseJsonField(rawWord.furigana_json ?? rawWord.furigana));
	const kanjiTags = cleanStringArray(parseJsonField(rawWord.kanji_tags_json ?? rawWord.kanjiTags));
	const kanaTags = cleanStringArray(parseJsonField(rawWord.kana_tags_json ?? rawWord.kanaTags));
	const writing = String(rawWord.writing ?? rawWord.word ?? rawWord.expression ?? rawWord.reading ?? "");
	const reading = String(rawWord.reading ?? "");
	const kanjiString = String(rawWord.kanjis ?? extractKanjiListFromText(writing).join("/"));
	const kanjiList = kanjiString
		.split("/")
		.map((kanji) => kanji.trim())
		.filter(Boolean);
	const meaningGroups = extractMeaningGroups(meanings);
	const glosses = extractGlosses(meaningGroups);

	return {
		id: rawWord.id ?? null,
		index,
		dictionaryId: String(rawWord.dictionary_id ?? rawWord.dictionaryId ?? ""),
		writing,
		reading,
		furigana,
		meaningGroups,
		glosses,
		mainMeaning: formatMainMeaning(meaningGroups, glosses, partOfSpeech),
		partOfSpeech,
		kanjiTags,
		kanaTags,
		kanjiCommon: Number(rawWord.kanji_common ?? rawWord.kanjiCommon ?? 0),
		readingCommon: Number(rawWord.reading_common ?? rawWord.readingCommon ?? 0),
		isNew: Boolean(Number(rawWord.is_new ?? rawWord.isNew ?? 0)),
		scoreFinal: normalizeNumber(rawWord.score_final ?? rawWord.scoreFinal ?? rawWord.score),
		kanjis: kanjiString,
		kanjiList,
		extraKanjis: kanjiList.filter((kanji) => kanji !== currentKanji),
		hasFurigana: furigana.length > 0,
		raw: rawWord,
	};
}

function parseJsonField(value) {
	if (value === null || value === undefined || value === "") {
		return [];
	}

	if (Array.isArray(value)) {
		return value;
	}

	if (typeof value === "object") {
		return value;
	}

	if (typeof value !== "string") {
		return [];
	}

	try {
		return JSON.parse(value);
	} catch (error) {
		return value
			.split(",")
			.map((part) => part.trim())
			.filter(Boolean);
	}
}

function cleanStringArray(value) {
	if (!Array.isArray(value)) {
		if (typeof value === "string" && value.trim()) {
			return [value.trim()];
		}

		return [];
	}

	const strings = [];

	for (const item of value) {
		if (item === null || item === undefined) {
			continue;
		}

		const text = String(item).trim();

		if (text) {
			strings.push(text);
		}
	}

	return [...new Set(strings)];
}

function normalizeNumber(value) {
	if (value === null || value === undefined || value === "") {
		return null;
	}

	const number = Number(value);

	if (Number.isNaN(number)) {
		return null;
	}

	return number;
}

function normalizeRadicals(value) {
	if (!Array.isArray(value)) {
		return [];
	}

	const radicals = [];

	for (const radical of value) {
		if (typeof radical === "object" && radical !== null) {
			radicals.push({
				type: radical.type ?? "radical",
				value: radical.value ?? radical.radical ?? "",
			});
		} else if (radical !== null && radical !== undefined) {
			radicals.push({
				type: "radical",
				value: radical,
			});
		}
	}

	return radicals;
}

function normalizeFurigana(value) {
	if (!Array.isArray(value)) {
		return [];
	}

	const parts = [];

	for (const part of value) {
		if (typeof part === "string") {
			parts.push({ ruby: part });
			continue;
		}

		if (typeof part === "object" && part !== null) {
			parts.push({
				ruby: String(part.ruby ?? part.text ?? ""),
				rt: part.rt ?? part.reading ?? "",
			});
		}
	}

	return parts.filter((part) => part.ruby);
}

function extractMeaningGroups(meanings) {
	if (!Array.isArray(meanings)) {
		return [];
	}

	const groups = [];

	for (const meaning of meanings) {
		if (typeof meaning !== "object" || meaning === null) {
			continue;
		}

		const glosses = [];

		if (Array.isArray(meaning.gloss)) {
			for (const gloss of meaning.gloss) {
				if (typeof gloss === "object" && gloss !== null && gloss.text) {
					glosses.push(String(gloss.text));
				} else if (gloss) {
					glosses.push(String(gloss));
				}
			}
		}

		groups.push({
			partOfSpeech: cleanStringArray(meaning.partOfSpeech),
			appliesToKanji: cleanStringArray(meaning.appliesToKanji),
			appliesToKana: cleanStringArray(meaning.appliesToKana),
			misc: cleanStringArray(meaning.misc),
			field: cleanStringArray(meaning.field),
			dialect: cleanStringArray(meaning.dialect),
			info: cleanStringArray(meaning.info),
			related: flattenNestedTagList(meaning.related),
			antonym: flattenNestedTagList(meaning.antonym),
			languageSource: flattenNestedTagList(meaning.languageSource),
			glosses,
		});
	}

	return groups;
}

function extractGlosses(meaningGroups) {
	const glosses = [];

	for (const group of meaningGroups) {
		for (const gloss of group.glosses) {
			if (!glosses.includes(gloss)) {
				glosses.push(gloss);
			}
		}
	}

	return glosses;
}

function formatMainMeaning(meaningGroups, glosses, partOfSpeech) {
	if (!glosses.length) {
		return "Sem tradução carregada.";
	}

	const firstGlosses = glosses.slice(0, 4);
	const isSuffixLike = partOfSpeech.includes("suf") || partOfSpeech.includes("n-suf");
	const hasOnlySuffixGlosses = firstGlosses.every((gloss) => String(gloss).trim().startsWith("-"));
	const infoTexts = [];

	for (const group of meaningGroups) {
		for (const info of group.info ?? []) {
			if (!infoTexts.includes(info)) {
				infoTexts.push(info);
			}
		}
	}

	if (isSuffixLike && hasOnlySuffixGlosses) {
		const suffixes = firstGlosses.join(", ");
		const adjectiveInfo = infoTexts.find((info) => /form adjectives/i.test(info));

		if (adjectiveInfo) {
			return `forma adjetivos a partir de substantivos (${suffixes})`;
		}

		return `sufixo ou terminação (${suffixes})`;
	}

	return firstGlosses.join("; ");
}

function flattenNestedTagList(value) {
	if (!Array.isArray(value)) {
		return [];
	}

	const tags = [];

	for (const item of value) {
		if (Array.isArray(item)) {
			const text = item
				.flat(Infinity)
				.filter((part) => part !== null && part !== undefined && part !== "")
				.map(String)
				.join("・");

			if (text) {
				tags.push(text);
			}

			continue;
		}

		if (item !== null && item !== undefined && item !== "") {
			tags.push(String(item));
		}
	}

	return tags;
}

function extractKanjiListFromText(text) {
	const kanjis = [];

	for (const char of String(text)) {
		if (isKanji(char) && !kanjis.includes(char)) {
			kanjis.push(char);
		}
	}

	return kanjis;
}

function buildWordSummary(words) {
	const total = words.length;
	const bothCommon = words.filter((word) => word.kanjiCommon && word.readingCommon).length;
	const missingFurigana = words.filter((word) => !word.hasFurigana).length;
	const maxScore = words.reduce((max, word) => {
		if (word.scoreFinal === null) {
			return max;
		}

		return Math.max(max, word.scoreFinal);
	}, 0);

	return {
		total,
		bothCommon,
		missingFurigana,
		maxScore,
	};
}

function inferKanjiSources(kanjis) {
	for (let index = 0; index < kanjis.length; index++) {
		const currentKanji = kanjis[index];

		if (index === 0) {
			currentKanji.reasons = createKanjiReasons(currentKanji, index);
			continue;
		}

		const source = findSourceForKanji(kanjis, currentKanji.char, index);

		if (source) {
			currentKanji.sourceChar = source.sourceChar;
			currentKanji.sourceWord = source.word;
			currentKanji.sourceWordId = source.word.id;
		}

		currentKanji.reasons = createKanjiReasons(currentKanji, index);
	}
}

function findSourceForKanji(kanjis, targetChar, currentIndex) {
	for (let kanjiIndex = 0; kanjiIndex < currentIndex; kanjiIndex++) {
		const sourceKanji = kanjis[kanjiIndex];

		for (const word of sourceKanji.words) {
			if (word.kanjiList.includes(targetChar)) {
				return {
					sourceChar: sourceKanji.char,
					word,
				};
			}
		}
	}

	return null;
}

function createKanjiReasons(data, index) {
	const reasons = [];

	if (index === 0) {
		reasons.push("Kanji inicial da corrente atual.");
	} else if (data.sourceWord) {
		reasons.push(`Entrou na corrente pela palavra ${data.sourceWord.writing} (${data.sourceWord.reading}), vista no kanji ${data.sourceChar}.`);
	} else if (data.sourceChar) {
		reasons.push(`Entrou na corrente a partir do kanji ${data.sourceChar}.`);
	} else {
		reasons.push("Entrou na corrente por expansão do algoritmo.");
	}

	if (data.score !== null) {
		reasons.push(`Score do kanji: ${data.score}. Menor score indica prioridade maior.`);
	}

	if (data.frequencyRank !== null) {
		reasons.push(`Frequência KANJIDIC: ${data.frequencyRank}.`);
	}

	if (data.grade !== null || data.jlptOldLevel !== null || data.strokeCount !== null) {
		const pieces = [];

		if (data.grade !== null) {
			pieces.push(`grade ${data.grade}`);
		}

		if (data.jlptOldLevel !== null) {
			pieces.push(`JLPT antigo ${data.jlptOldLevel}`);
		}

		if (data.strokeCount !== null) {
			pieces.push(`${data.strokeCount} traços`);
		}

		reasons.push(`Metadados: ${pieces.join(", ")}.`);
	}

	if (data.wordSummary.total) {
		reasons.push(`${data.wordSummary.total} palavras carregadas; ${data.wordSummary.bothCommon}/${data.wordSummary.total} com escrita e leitura comuns.`);
	}

	if (data.wordSummary.missingFurigana) {
		reasons.push(`${data.wordSummary.missingFurigana} palavra(s) sem furigana carregado; a interface usa fallback com escrita e leitura.`);
	}

	return reasons;
}

async function startSession(mode, loadingButton) {
	if (state.isLoading) {
		return;
	}

	setLoadingState(true, loadingButton, "Preparando corrente...");

	try {
		await refreshSessionStatus();

		if (state.hasActiveSession) {
			const action = await chooseActiveSessionAction();

			if (action === "cancel") {
				return;
			}

			if (action === "abandon") {
				await abandonActiveSession();
			}
		}

		const sessionData = await getSessionData(mode);

		state.mode = mode;
		state.currentIndex = -1;
		state.viewingIndex = -1;
		state.selectedRating = null;
		state.queue = sessionData.queue;
		state.kanjiData = sessionData.kanjiData;
		state.chain = [];
		state.sessionId = sessionData.sessionId;
		state.hasActiveSession = Boolean(sessionData.sessionId);
		notifyDailyStatusChanged();
		state.sessionLimit = state.queue.length || DEFAULT_SESSION_KANJI_LIMIT;
		state.wordLimit = getLargestWordCount(sessionData.kanjiData);
		state.rawResponse = sessionData.rawResponse;
		state.isPostSessionReview = false;

		elements.startPanel.classList.add("is-hidden");
		elements.trainingPanel.classList.remove("is-hidden");
		setHero(mode);
		restoreSessionProgress(sessionData);
	} catch (error) {
		showStartError(error);
	} finally {
		setLoadingState(false);
	}
}

async function chooseActiveSessionAction() {
	const result = await Swal.fire({
		title: "Sessão não terminada encontrada",
		text: "Você pode retomar a corrente atual ou abandoná-la para iniciar outra.",
		icon: "warning",
		showDenyButton: true,
		showCancelButton: true,
		confirmButtonText: "Retomar",
		denyButtonText: "Abandonar e iniciar outra",
		cancelButtonText: "Cancelar",
		reverseButtons: true,
	});

	if (result.isConfirmed) {
		return "resume";
	}

	if (result.isDenied) {
		return "abandon";
	}

	return "cancel";
}

function restoreSessionProgress(sessionData) {
	const firstPendingIndex = sessionData.kanjis.findIndex((kanji) => !kanji.rating);
	const currentIndex = firstPendingIndex === -1
		? sessionData.kanjis.length - 1
		: firstPendingIndex;

	state.currentIndex = currentIndex;
	state.viewingIndex = currentIndex;
	state.selectedRating = null;
	state.chain = sessionData.kanjis.slice(0, currentIndex + 1).map((data) => ({
		char: data.char,
		sourceChar: data.sourceChar ?? null,
		sourceWord: data.sourceWord?.writing ?? null,
		rating: data.rating,
	}));

	if (firstPendingIndex === -1) {
		enterPostSessionReview();
		return;
	}

	renderCurrentView();
	renderChain();
	resetRating();
	elements.stepCounter.textContent = `${state.currentIndex + 1} / ${state.queue.length}`;
}

async function exploreKanji(char, loadingButton) {
	setLoadingState(true, loadingButton, "Buscando kanji...");

	try {
		const sessionData = await getExploreData(char);

		state.mode = "explore";
		state.currentIndex = 0;
		state.viewingIndex = 0;
		state.selectedRating = null;
		state.queue = sessionData.queue;
		state.kanjiData = sessionData.kanjiData;
		state.sessionLimit = state.queue.length || DEFAULT_SESSION_KANJI_LIMIT;
		state.wordLimit = getLargestWordCount(sessionData.kanjiData);
		state.rawResponse = sessionData.rawResponse;
		state.isPostSessionReview = false;
		state.chain = state.queue.map((kanjiChar) => {
			const data = state.kanjiData[kanjiChar];

			return {
				char: kanjiChar,
				sourceChar: data?.sourceChar ?? null,
				sourceWord: data?.sourceWord?.writing ?? null,
				rating: null,
			};
		});

		elements.startPanel.classList.add("is-hidden");
		elements.trainingPanel.classList.remove("is-hidden");
		setHero("explore");
		renderCurrentView();
		renderChain();

		elements.ratingPanel.classList.add("is-hidden");
		elements.nextKanjiButton.disabled = true;
		elements.stepCounter.textContent = `Exploração 1 / ${state.queue.length}`;
	} catch (error) {
		showStartError(error);
	} finally {
		setLoadingState(false);
	}
}

function getLargestWordCount(kanjiData) {
	let largest = DEFAULT_SESSION_WORD_LIMIT;

	for (const data of Object.values(kanjiData)) {
		if (Array.isArray(data.words)) {
			largest = Math.max(largest, data.words.length);
		}
	}

	return largest;
}

async function handleNextKanjiAction() {
	if (state.isPostSessionReview) {
		finishSession();
		return;
	}

	if (state.viewingIndex !== state.currentIndex) {
		returnToCurrentKanji();
		return;
	}

	if (!state.selectedRating || state.isSubmittingRating) {
		return;
	}

	const currentChar = state.queue[state.currentIndex];
	const currentData = getKanjiData(currentChar);
	const selectedRating = state.selectedRating;

	setRatingSubmittingState(true);

	try {
		const result = await submitRating(
			state.sessionId,
			currentData.id,
			selectedRating,
		);

		if (state.chain[state.currentIndex]) {
			state.chain[state.currentIndex].rating = result.rating ?? selectedRating;
		}

		state.selectedRating = null;
		renderChain();

		if (result.completed || state.currentIndex + 1 >= state.queue.length) {
			enterPostSessionReview();
			return;
		}

		loadNextKanji();
	} catch (error) {
		await showActionError(error);
	} finally {
		setRatingSubmittingState(false);
	}
}

function setRatingSubmittingState(isSubmitting) {
	state.isSubmittingRating = isSubmitting;

	for (const button of elements.ratingActions.querySelectorAll(".rating-button")) {
		button.disabled = isSubmitting;
	}

	if (isSubmitting) {
		elements.nextKanjiButton.textContent = "Salvando nota...";
		elements.nextKanjiButton.disabled = true;
		return;
	}

	updateRatingPanel(state.viewingIndex === state.currentIndex);
}

async function showActionError(error) {
	console.error(error);

	await Swal.fire({
		title: "Não foi possível salvar",
		text: error?.message || "Erro desconhecido ao registrar a nota.",
		icon: "error",
		confirmButtonText: "Fechar",
	});
}

function loadNextKanji() {
	const nextIndex = state.currentIndex + 1;
	const char = state.queue[nextIndex];

	if (!char) {
		enterPostSessionReview();
		return;
	}

	state.currentIndex = nextIndex;
	state.viewingIndex = nextIndex;
	state.selectedRating = null;

	const data = getKanjiData(char);

	state.chain.push({
		char,
		sourceChar: data.sourceChar ?? state.chain.at(-1)?.char ?? null,
		sourceWord: data.sourceWord?.writing ?? null,
		rating: null,
	});

	renderCurrentView();
	renderChain();
	resetRating();
	elements.stepCounter.textContent = `${state.currentIndex + 1} / ${state.queue.length}`;
}

function enterPostSessionReview() {
	state.isPostSessionReview = true;
	state.viewingIndex = state.currentIndex;
	state.hasActiveSession = false;
	notifyDailyStatusChanged();

	if (state.mode === "daily") {
		state.startedToday = true;
	}

	elements.heroEyebrow.textContent = "復習";
	elements.heroTitle.textContent = "Sessão concluída — revisão livre";
	elements.heroText.textContent = `${buildCompletionText()} Revise qualquer kanji da corrente e encerre quando quiser.`;
	elements.sessionModeLabel.textContent = "Revisão da sessão";

	renderCurrentView();
	renderChain();
	updateDailyStartState();
}

function returnToCurrentKanji() {
	state.viewingIndex = state.currentIndex;
	renderCurrentView();
	renderChain();
}

function finishSession() {
	state.isPostSessionReview = false;
	state.mode = null;
	state.currentIndex = -1;
	state.viewingIndex = -1;
	state.selectedRating = null;
	state.queue = [];
	state.kanjiData = {};
	state.chain = [];
	state.sessionId = null;
	state.rawResponse = null;

	elements.trainingPanel.classList.add("is-hidden");
	elements.startPanel.classList.remove("is-hidden");
	renderDailyStudyEstimate();
	elements.ratingPanelWrapper.classList.add("is-hidden");

	elements.heroEyebrow.textContent = "準備";
	elements.heroTitle.textContent = "Escolha como quer estudar agora";
	elements.heroText.textContent = "Comece o treino diário, faça uma sessão extra ou explore a corrente de um kanji manualmente.";

	updateDailyStartState();
	window.scrollTo({ top: 0, behavior: "smooth" });
}

function buildCompletionText() {
	const rated = state.chain.filter((item) => item.rating).length;

	return `A corrente terminou com ${state.chain.length} kanjis. Você avaliou ${rated} item(ns).`;
}

function renderSessionSummary() {
	const ratings = {
		terrible: 0,
		bad: 0,
		good: 0,
		excellent: 0,
	};

	for (const item of state.chain) {
		if (item.rating && ratings[item.rating] !== undefined) {
			ratings[item.rating]++;
		}
	}

	return `
		<div class="session-summary-grid">
			${renderSummaryItem("Kanjis", state.chain.length)}
			${renderSummaryItem("Péssimo", ratings.terrible)}
			${renderSummaryItem("Ruim", ratings.bad)}
			${renderSummaryItem("Bom", ratings.good)}
			${renderSummaryItem("Excelente", ratings.excellent)}
		</div>
	`;
}

function renderSummaryItem(label, value) {
	return `
		<span class="summary-item">
			<strong>${escapeHtml(value)}</strong>
			<small>${escapeHtml(label)}</small>
		</span>
	`;
}

function setHero(mode) {
	const [eyebrow, title, text] = SESSION_LABELS[mode] ?? SESSION_LABELS.daily;

	elements.heroEyebrow.textContent = eyebrow;
	elements.heroTitle.textContent = title;
	elements.heroText.textContent = text;
	elements.sessionModeLabel.textContent = title;
}

function setLoadingState(
	isLoading,
	loadingButton = null,
	loadingLabel = "Carregando..."
) {
	state.isLoading = isLoading;

	const buttons = [
		elements?.startDailyButton,
		elements?.startExtraButton,
		elements?.startReviewButton,
		elements?.reviewPreviousButton,
		elements?.searchKanjiButton,
	].filter(Boolean);

	for (const button of buttons) {
		const isComingSoon = button.dataset.comingSoon === "true";

		button.disabled = isLoading || isComingSoon;
		button.setAttribute(
			"aria-disabled",
			String(isLoading || isComingSoon)
		);

		if (!isLoading && button.classList.contains("is-action-loading")) {
			button.textContent =
				button.dataset.loadingOriginalText ||
				button.textContent;

			button.classList.remove("is-action-loading");
			delete button.dataset.loadingOriginalText;
		}
	}

	if (isLoading && loadingButton) {
		loadingButton.dataset.loadingOriginalText =
			loadingButton.textContent;

		loadingButton.textContent = loadingLabel;
		loadingButton.classList.add("is-action-loading");
	}

	if (!isLoading) {
		updateDailyStartState();
	}
}

function showStartError(error) {
	console.error(error);

	const message = error?.message || "Erro desconhecido ao carregar a corrente.";

	elements.startPanel.classList.remove("is-hidden");
	elements.trainingPanel.classList.add("is-hidden");
	elements.heroEyebrow.textContent = "エラー";
	elements.heroTitle.textContent = "Não consegui carregar a corrente";
	elements.heroText.textContent = message;

	Swal.fire({
		icon: "error",
		title: "Não consegui carregar a corrente",
		text: message,
		confirmButtonText: "Fechar",
	});
}

function getKanjiData(char) {
	return state.kanjiData[char] ?? {
		char,
		meaning: "Dados do kanji não carregados.",
		meanings: [],
		onReadings: [],
		kunReadings: [],
		nanori: [],
		radicals: [],
		strokeCount: null,
		frequencyRank: null,
		grade: null,
		jlptOldLevel: null,
		score: null,
		unicode: null,
		reasons: ["Nenhum motivo de seleção foi carregado para este kanji."],
		words: [],
		wordSummary: {
			total: 0,
			bothCommon: 0,
			missingFurigana: 0,
			maxScore: 0,
		},
	};
}

function renderCurrentView() {
	const currentItem = state.chain[state.currentIndex];
	const viewingItem = state.chain[state.viewingIndex] ?? currentItem;

	if (!viewingItem) {
		return;
	}

	const isCurrent = state.mode === "explore" || viewingItem === currentItem;
	const data = getKanjiData(viewingItem.char);

	elements.currentTitle.textContent = state.mode === "explore"
		? "Kanji selecionado"
		: state.isPostSessionReview
			? "Revendo kanji estudado"
			: isCurrent
				? "Kanji atual"
				: "Revendo kanji visto";
	elements.kanjiDisplay.innerHTML = `
		<span class="kanji-main-status-wrap">
			${renderKanjiElement(data.char, ["kanji-main"])}
			${renderNewItemIndicator("kanji", data.isNew, ["new-item-indicator-main"])}
		</span>
	`;
	elements.kanjiMeaning.innerHTML = renderMeaningBlock(data);
	elements.kanjiReadings.innerHTML = renderReadingGroups(data);
	elements.kanjiFrequency.innerHTML = renderKanjiStats(data);
	elements.reasonList.innerHTML = renderReasonList(data);
	elements.wordList.innerHTML = data.words.length
		? data.words.map((word) => renderWordCard(word, data)).join("")
		: `<p class="empty-state">Nenhuma palavra carregada para este kanji ainda.</p>`;

	if (state.isPostSessionReview) {
		elements.wordList.insertAdjacentHTML(
			"afterbegin",
			`<p class="preview-hint">A sessão já foi concluída. Revise a corrente livremente e encerre quando quiser.</p>`
		);
	} else if (!isCurrent && state.mode !== "explore") {
		elements.wordList.insertAdjacentHTML(
			"afterbegin",
			`<p class="preview-hint">Você está revendo ${escapeHtml(viewingItem.char)}. Use o botão abaixo para voltar ao kanji atual.</p>`
		);
	}

	if (state.mode === "explore") {
		elements.stepCounter.textContent = `Exploração ${state.viewingIndex + 1} / ${state.queue.length}`;
	} else if (state.isPostSessionReview) {
		elements.stepCounter.textContent = `Revisão ${state.viewingIndex + 1} / ${state.chain.length}`;
	}

	window.scrollTo({
		top: 0,
		behavior: "smooth",
	});

	updateRatingPanel(isCurrent);
}

function updateRatingPanel(isCurrent) {
	const isExplore = state.mode === "explore";
	elements.ratingPanelWrapper.classList.toggle("is-hidden", isExplore);
	elements.ratingPanel.classList.toggle("is-hidden", isExplore);

	if (isExplore) {
		return;
	}

	if (state.isPostSessionReview) {
		elements.ratingKicker.textContent = "Revisão livre";
		elements.ratingTitle.textContent = "Revise a corrente pelo tempo que quiser";
		elements.ratingActions.classList.add("is-hidden");
		elements.selectedRatingText.classList.add("is-hidden");
		elements.nextKanjiButton.textContent = "Encerrar sessão";
		elements.nextKanjiButton.disabled = false;
		return;
	}

	if (!isCurrent) {
		elements.ratingKicker.textContent = "Revendo a corrente";
		elements.ratingTitle.textContent = "Voltar ao kanji que ainda precisa ser avaliado";
		elements.ratingActions.classList.add("is-hidden");
		elements.selectedRatingText.classList.add("is-hidden");
		elements.nextKanjiButton.textContent = "Voltar ao kanji atual";
		elements.nextKanjiButton.disabled = false;
		return;
	}

	elements.ratingKicker.textContent = "Antes de avançar";
	elements.ratingTitle.textContent = "Como você entendeu este kanji?";
	elements.ratingActions.classList.remove("is-hidden");
	elements.selectedRatingText.classList.remove("is-hidden");
	elements.nextKanjiButton.textContent = state.selectedRating
		? state.currentIndex + 1 >= state.queue.length
			? "Concluir estudo e revisar"
			: "Avançar para o próximo kanji"
		: "Selecionar nota para avançar";
	elements.nextKanjiButton.disabled = !state.selectedRating;
}

function renderMeaningBlock(data) {
	if (!data.meanings.length) {
		return `<span class="muted-text">Sem significado carregado.</span>`;
	}

	return `
		<div class="meaning-stack">
			${data.meanings.map((meaning) => `<span class="meaning-chip">${escapeHtml(meaning)}</span>`).join("")}
		</div>
	`;
}

function renderReadingGroups(data) {
	const groups = [
		["音読み", data.onReadings],
		["訓読み", data.kunReadings],
		["名乗り", data.nanori],
	];

	return `
		<div class="reading-groups">
			${groups.map(([label, readings]) => renderReadingGroup(label, readings)).join("")}
		</div>
	`;
}

function renderReadingGroup(label, readings) {
	return `
		<div class="reading-group">
			${renderReadingLabel(label)}
			<div>
				${readings.length
					? readings.map((reading) => `<span class="reading-chip">${escapeHtml(reading)}</span>`).join("")
					: `<span class="muted-text">-</span>`}
			</div>
		</div>
	`;
}

function renderReadingLabel(label) {
	const readings = {
		"音読み": "おんよみ",
		"訓読み": "くんよみ",
		"名乗り": "なのり",
	};

	return `
		<strong class="section-ruby-label">
			<span class="section-ruby-reading">${escapeHtml(readings[label] ?? "")}</span>
			<span>${escapeHtml(label)}</span>
		</strong>
	`;
}

function renderKanjiStats(data) {
	const score = data.score === null || data.score === undefined || data.score === "" ? "-" : data.score;
	const frequency = data.frequencyRank === null || data.frequencyRank === undefined || data.frequencyRank === "" ? "-" : data.frequencyRank;

	return `
		<div class="kanji-stat-compact">
			<div class="kanji-priority-row">
				<span class="kanji-priority-chip" title="Score de prioridade: ${escapeHtml(score)}" aria-label="Score de prioridade: ${escapeHtml(score)}">
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<circle cx="12" cy="12" r="8"></circle>
						<circle cx="12" cy="12" r="3"></circle>
						<path d="M12 2v3M22 12h-3M12 22v-3M2 12h3"></path>
					</svg>
					<strong>${escapeHtml(score)}</strong>
				</span>

				<span class="kanji-priority-chip" title="Posição de frequência: ${escapeHtml(frequency)}" aria-label="Posição de frequência: ${escapeHtml(frequency)}">
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path d="M5 19v-5M10 19v-8M15 19V8M20 19V5"></path>
					</svg>
					<strong>${escapeHtml(frequency)}</strong>
				</span>
			</div>

			<div class="kanji-basic-stat-row">
				${renderStatChip("Traços", data.strokeCount)}
				${renderStatChip("Grade", data.grade)}
				${renderStatChip("JLPT antigo", data.jlptOldLevel)}
			</div>
		</div>
	`;
}

function renderStatChip(label, value) {
	const text = value === null || value === undefined || value === "" ? "-" : value;

	return `
		<span class="stat-chip">
			<small>${escapeHtml(label)}</small>
			<strong>${escapeHtml(text)}</strong>
		</span>
	`;
}

function renderReasonList(data) {
	return data.reasons
		.map((reason) => `<li>${renderJapaneseText(reason)}</li>`)
		.join("");
}

function renderNewItemIndicator(type, isNew, extraClasses = []) {
	if (!isNew) {
		return "";
	}

	const isWord = type === "word";
	const description = isWord
		? "Nova palavra — nunca estudada antes"
		: "Novo kanji — nunca estudado antes";
	const classes = [
		"new-item-indicator",
		`new-item-indicator-${isWord ? "word" : "kanji"}`,
		...extraClasses,
	];

	return `
		<span
			class="${classes.join(" ")}"
			tabindex="0"
			aria-label="${escapeHtml(description)}"
			data-tippy-content="${escapeHtml(description)}"
		>
			<span class="new-item-indicator-icon" aria-hidden="true">
				<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">
					<path d="M12 3.5c.7 3.8 2.7 5.8 6.5 6.5-3.8.7-5.8 2.7-6.5 6.5-.7-3.8-2.7-5.8-6.5-6.5 3.8-.7 5.8-2.7 6.5-6.5Z"></path>
					<path d="M18.5 3.5c.25 1.4 1.1 2.25 2.5 2.5-1.4.25-2.25 1.1-2.5 2.5-.25-1.4-1.1-2.25-2.5-2.5 1.4-.25 2.25-1.1 2.5-2.5Z"></path>
				</svg>
			</span>
			<span class="new-item-indicator-label">Novo</span>
		</span>
	`;
}

function renderWordCard(word, data) {
	const commonClass = word.kanjiCommon && word.readingCommon ? "common-on" : "common-off";
	const detailsId = `word-detail-${data.index}-${word.index}`;

	return `
		<article class="word-card ${commonClass}">
			<div class="word-card-header">
				<div class="word-main">
					<div class="word-title-row">
						<strong>${renderWordFurigana(word, data.index)}</strong>
						${renderNewItemIndicator("word", word.isNew)}
					</div>
					<span class="word-reading">${escapeHtml(word.reading || "-")}</span>
				</div>

				<div class="word-header-tools">
					<div class="word-score-box">
						<small>score</small>
						<strong>${escapeHtml(word.scoreFinal ?? "-")}</strong>
					</div>
					${renderCommonIndicators(word)}
				</div>
			</div>

			<p class="word-meaning">${escapeHtml(word.mainMeaning)}</p>

			<div class="word-quick-row">
				${renderWordQuickBlock("Classe", renderPosBadges(word.partOfSpeech))}
			</div>

			<div class="word-detail-popover-wrap">
				<button
					type="button"
					class="word-detail-trigger"
					data-tippy-content-id="${detailsId}"
				>
					Sentidos e dados completos (${word.meaningGroups.length})
				</button>

				<div class="word-detail-popover-template" id="${detailsId}" hidden>
					<div class="word-detail-content">
						<div class="word-meta-grid">
							${renderWordMeta("ID", word.dictionaryId || "-")}
							${renderWordMeta("Kanjis", renderKanjiList(word.kanjiList, data.index), true)}
							${renderWordMeta("Furigana", word.hasFurigana ? "sim" : "não")}
							${renderWordMeta("Score", word.scoreFinal ?? "-")}
						</div>

						${renderTagSection("Tags da escrita", word.kanjiTags, FORM_TAG_LABELS)}
						${renderTagSection("Tags da leitura", word.kanaTags, FORM_TAG_LABELS)}
						${renderMeaningDetails(word)}
					</div>
				</div>
			</div>
		</article>
	`;
}

function renderWordQuickBlock(label, value) {
	return `
		<div class="word-quick-block">
			<small>${escapeHtml(label)}</small>
			<div>${value}</div>
		</div>
	`;
}

function renderWordMeta(label, value, isHtml = false) {
	return `
		<div class="word-meta-item">
			<small>${escapeHtml(label)}</small>
			<div>${isHtml ? value : escapeHtml(value)}</div>
		</div>
	`;
}

function renderPosBadges(tags) {
	if (!tags.length) {
		return `<span class="muted-text">-</span>`;
	}

	return tags.map((tag) => {
		const label = POS_LABELS[tag] ?? tag;
		const title = POS_LABELS[tag] ? `${tag}: ${POS_LABELS[tag]}` : tag;

		return `<span class="tag-chip pos-chip" title="${escapeHtml(title)}">${escapeHtml(label)}</span>`;
	}).join("");
}

function renderCommonIndicators(word) {
	return `
		<div class="common-indicators">
			${renderCommonIndicator("writing", Boolean(word.kanjiCommon))}
			${renderCommonIndicator("reading", Boolean(word.readingCommon))}
		</div>
	`;
}

function renderCommonIndicator(type, isCommon) {
	const isWriting = type === "writing";
	const label = isWriting ? "Escrita" : "Leitura";
	const stateClass = isCommon ? "is-common" : "is-uncommon";
	const stateLabel = isCommon ? "comum" : "não comum";
	const stateIcon = isCommon ? "✓" : "×";
	const subjectIcon = isWriting
		? `
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d="M4 20l4.1-.9L18.9 8.3a1.6 1.6 0 0 0 0-2.2l-1-1a1.6 1.6 0 0 0-2.2 0L4.9 15.9z"></path>
				<path d="M13.8 6.2l4 4"></path>
				<path d="M4 20l3.1-3.1"></path>
			</svg>
		`
		: `
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d="M6.5 4.5h11a3 3 0 0 1 3 3v6.8a3 3 0 0 1-3 3H12l-3.8 3v-3H6.5a3 3 0 0 1-3-3V7.5a3 3 0 0 1 3-3z"></path>
				<text x="12" y="12.9" text-anchor="middle" font-size="8.8" font-weight="800" fill="currentColor" stroke="none" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">あ</text>
			</svg>
		`;

	return `
		<span
			class="common-indicator ${stateClass}"
			title="${escapeHtml(`${label}: ${stateLabel}`)}"
			aria-label="${escapeHtml(`${label}: ${stateLabel}`)}"
		>
			<span class="common-indicator-subject" aria-hidden="true">${subjectIcon}</span>
			<span class="common-indicator-state" aria-hidden="true">${stateIcon}</span>
		</span>
	`;
}

function renderKanjiList(kanjis, baseIndex = null) {
	if (!kanjis.length) {
		return `<span class="muted-text">-</span>`;
	}

	return kanjis.map((kanji) => renderKanjiElement(kanji, [], { highlightFuture: baseIndex !== null, baseIndex })).join("");
}

function renderTagSection(title, tags, labels = {}) {
	if (!tags.length) {
		return "";
	}

	return `
		<div class="word-tag-section">
			<small>${escapeHtml(title)}</small>
			<div>${tags.map((tag) => {
				const code = String(tag).trim().replace(/^&/, "").replace(/;$/, "");
				const translated = labels[code] ?? code;
				const titleText = labels[code] ? `${code}: ${translated}` : code;

				return `<span class="tag-chip" title="${escapeHtml(titleText)}">${escapeHtml(translated)}</span>`;
			}).join("")}</div>
		</div>
	`;
}

function renderMeaningDetails(word) {
	if (!word.meaningGroups.length) {
		return "";
	}

	return `
		<section class="word-senses">
			<strong>Sentidos completos</strong>
			<div class="meaning-detail-list">
				${word.meaningGroups.map((group, index) => renderMeaningGroup(group, index)).join("")}
			</div>
		</section>
	`;
}

function renderMeaningGroup(group, index) {
	return `
		<div class="meaning-detail">
			<div class="meaning-detail-title">
				<strong>${index + 1}.</strong>
				${renderPosBadges(group.partOfSpeech)}
			</div>

			<p>${escapeHtml(group.glosses.join("; "))}</p>

			${renderDetailTags("Observação deste sentido", group.misc, MISC_LABELS)}
			${renderDetailTags("campo", group.field)}
			${renderDetailTags("dialeto", group.dialect)}
			${renderDetailTags("info", group.info)}
			${renderDetailTags("relacionado", group.related)}
			${renderDetailTags("antônimo", group.antonym)}
		</div>
	`;
}

function renderDetailTags(label, tags, labels = {}) {
	const visibleTags = tags.filter((tag) => tag !== "*");

	if (!visibleTags.length) {
		return "";
	}

	return `
		<div class="detail-tag-row">
			<small>${escapeHtml(label)}</small>
			<div>${visibleTags.map((tag) => {
				const code = String(tag).trim().replace(/^&/, "").replace(/;$/, "");
				const translated = labels[code] ?? code;
				const titleText = labels[code] ? `${code}: ${translated}` : code;

				return `<span class="tag-chip subtle-chip" title="${escapeHtml(titleText)}">${escapeHtml(translated)}</span>`;
			}).join("")}</div>
		</div>
	`;
}

function renderChain() {
	elements.chainList.innerHTML = state.chain.map((item, index) => {
		const isCurrent = state.mode === "explore"
			? index === state.viewingIndex
			: state.isPostSessionReview
				? false
				: index === state.currentIndex;
		const isPreviewing = index === state.viewingIndex;
		const data = getKanjiData(item.char);
		const ratingClass = item.rating ? `rating-${item.rating}` : "";
		let sourceRatingClass = "";

		if (item.sourceChar) {
			for (let i = index - 1; i >= 0; i--) {
				if (state.chain[i].char === item.sourceChar && state.chain[i].rating) {
					sourceRatingClass = `source-rating-${state.chain[i].rating}`;
					break;
				}
			}
		}

		const label = getChainNodeLabel(index, isCurrent, isPreviewing);
		const sourceTitle = item.sourceWord
			? `Veio de ${item.sourceWord}`
			: item.sourceChar
				? `Veio de ${item.sourceChar}`
				: "Kanji inicial";

		return `
			${index === 0 ? "" : `<div class="chain-arrow">→</div>`}
			<button type="button" class="${[
				"chain-node",
				isCurrent ? "current" : "done",
				isPreviewing ? "previewing" : "",
				ratingClass,
			].filter(Boolean).join(" ")}" data-chain-index="${index}" data-kanji="${escapeHtml(item.char)}">
				${item.sourceChar ? `<span class="chain-source-badge ${sourceRatingClass}" title="${escapeHtml(sourceTitle)}">${escapeHtml(item.sourceChar)}</span>` : ""}
				${renderNewItemIndicator("kanji", data.isNew, ["new-item-indicator-chain"])}
				<span class="kanji-chain-wrap">${renderKanjiElement(item.char, ["kanji-chain"])}</span>
				<small>${escapeHtml(label)}</small>
				${data.score !== null ? `<span class="chain-score-badge">score ${escapeHtml(data.score)}</span>` : ""}
				${item.rating ? `<span class="chain-rating-badge">${escapeHtml(RATING_LABELS[item.rating])}</span>` : ""}
			</button>
		`;
	}).join("");
}

function getChainNodeLabel(index, isCurrent, isPreviewing) {
	if (state.mode === "explore") {
		return isPreviewing ? "selecionado" : "na corrente";
	}

	if (state.isPostSessionReview) {
		return isPreviewing ? "revendo" : "estudado";
	}

	if (isCurrent) {
		return "kanji atual";
	}

	if (isPreviewing) {
		return "revendo";
	}

	return "visto";
}

function resetRating() {
	state.selectedRating = null;
	elements.selectedRatingText.textContent = "Selecione uma nota";
	elements.selectedRatingText.className = "";
	elements.selectedRatingText.style.removeProperty("--selected-rating-color");
	elements.ratingActions.classList.remove("is-hidden");
	elements.nextKanjiButton.textContent = "Selecionar nota para avançar";
	elements.nextKanjiButton.disabled = true;

	for (const button of elements.ratingActions.querySelectorAll(".rating-button")) {
		button.classList.remove("selected");
	}
}

function selectRating(rating) {
	if (state.isPostSessionReview || state.viewingIndex !== state.currentIndex) {
		return;
	}

	state.selectedRating = rating;

	elements.selectedRatingText.textContent = RATING_LABELS[rating] ?? "Nota selecionada";
	elements.selectedRatingText.className = "rating-pill";
	elements.selectedRatingText.style.setProperty("--selected-rating-color", RATING_COLORS[rating] ?? "#686b73");
	elements.nextKanjiButton.textContent = state.currentIndex + 1 >= state.queue.length
		? "Concluir estudo e revisar"
		: "Avançar para o próximo kanji";
	elements.nextKanjiButton.disabled = false;

	for (const button of elements.ratingActions.querySelectorAll(".rating-button")) {
		button.classList.toggle("selected", button.dataset.rating === rating);
	}

	renderChain();
}

function renderWordFurigana(word, baseIndex = null) {
	const options = {
		highlightFuture: baseIndex !== null,
		baseIndex,
	};
	const copyText = escapeHtml(word.writing);

	if (!Array.isArray(word.furigana) || word.furigana.length === 0) {
		return `<span class="word-furigana" data-copy-text="${copyText}">${renderJapaneseText(word.writing, options)}</span>`;
	}

	return `<span class="word-furigana" data-copy-text="${copyText}">${word.furigana.map((part) => renderFuriganaPart(part, options)).join("")}</span>`;
}

function renderFuriganaPart(part, options = {}) {
	const text = String(part.ruby ?? part.text ?? "");
	const reading = part.rt ?? part.reading ?? "";

	if (!reading) {
		return `<span class="kana-text">${renderJapaneseText(text, options)}</span>`;
	}

	if ([...text].filter(isKanji).length > 1) {
		return `
			<span class="furigana-block">
				<span class="furigana-reading">${escapeHtml(reading)}</span>
				<span class="furigana-text">${renderJapaneseText(text, options)}</span>
			</span>
		`;
	}

	return [...text].map((char) => isKanji(char)
		? `<span class="furigana-unit"><span class="furigana-reading">${escapeHtml(reading)}</span>${renderKanjiElement(char, [], options)}</span>`
		: `<span class="kana-text">${escapeHtml(char)}</span>`
	).join("");
}

function renderJapaneseText(text, options = {}) {
	return [...String(text)].map((char) => isKanji(char) ? renderKanjiElement(char, [], options) : escapeHtml(char)).join("");
}

function renderKanjiElement(char, extraClasses = [], options = {}) {
	const classes = ["kanji", ...extraClasses];

	if (options.highlightFuture && Number.isInteger(options.baseIndex)) {
		const futureIndex = state.queue.indexOf(char);

		if (futureIndex > options.baseIndex) {
			classes.push("kanji-future");
		}
	}

	return `<span class="${classes.join(" ")}" data-kanji="${escapeHtml(char)}" tabindex="0">${escapeHtml(char)}</span>`;
}

function isKanji(char) {
	return /[\u3400-\u4dbf\u4e00-\u9fff]/u.test(char);
}

function escapeHtml(value) {
	return String(value)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#039;");
}

function getKanjiFromElement(kanjiElement) {
	const value = kanjiElement?.dataset.kanji || kanjiElement?.textContent || "";

	return Array.from(String(value).trim())[0] ?? "";
}

function createKanjiStrokeOrderContent(kanji) {
	const content = document.createElement("div");
	content.setAttribute("role", "status");
	content.style.display = "grid";
	content.style.gap = "8px";
	content.style.minWidth = "190px";
	content.style.padding = "4px";
	content.style.placeItems = "center";
	content.style.textAlign = "center";

	const title = document.createElement("strong");
	title.textContent = `Ordem de escrita — ${kanji}`;

	const status = document.createElement("span");
	status.textContent = "Carregando ordem dos traços...";
	status.style.color = "var(--muted, #686b73)";
	status.style.fontSize = "0.82rem";

	const image = document.createElement("img");
	image.alt = `Ordem de escrita do kanji ${kanji}`;
	image.decoding = "async";
	image.hidden = true;
	image.style.display = "block";
	image.style.width = "220px";
	image.style.maxWidth = "100%";
	image.style.height = "auto";
	image.style.aspectRatio = "1";
	image.style.objectFit = "contain";

	image.addEventListener("load", () => {
		status.remove();
		image.hidden = false;
		content.removeAttribute("role");
	});

	image.addEventListener("error", () => {
		image.remove();
		status.textContent = "Ordem de escrita indisponível para este kanji.";
	});

	content.append(title, status, image);
	image.src = `/stroke-order/${encodeURIComponent(kanji)}`;

	return content;
}

function showKanjiStrokeOrderTooltip(kanjiElement) {
	const kanji = getKanjiFromElement(kanjiElement);

	if (!kanji) {
		return;
	}

	if (typeof window.tippy !== "function") {
		console.warn("Tippy.js não foi carregado; a ordem de escrita não pode ser exibida.");
		return;
	}

	if (activeKanjiStrokeOrderTooltip) {
		activeKanjiStrokeOrderTooltip.destroy();
		activeKanjiStrokeOrderTooltip = null;
	}

	const createdTooltip = window.tippy(kanjiElement, {
		allowHTML: true,
		interactive: true,
		appendTo: () => document.body,
		placement: "auto",
		theme: "kanji-chain",
		maxWidth: 300,
		trigger: "manual",
		hideOnClick: true,
		content: createKanjiStrokeOrderContent(kanji),
		onClickOutside(instance) {
			instance.hide();
		},
		onHidden(instance) {
			if (activeKanjiStrokeOrderTooltip === instance) {
				activeKanjiStrokeOrderTooltip = null;
			}

			instance.destroy();
		},
	});

	const tooltip = Array.isArray(createdTooltip)
		? createdTooltip[0]
		: createdTooltip;

	if (!tooltip) {
		return;
	}

	activeKanjiStrokeOrderTooltip = tooltip;
	tooltip.show();
}

function initializeWordDetailTooltips() {
	if (!window.tippy?.delegate) {
		console.warn("Tippy.js não foi carregado; os detalhes das palavras ficarão indisponíveis.");
		return;
	}

	window.tippy.delegate(document.body, {
		target: ".word-detail-trigger",
		allowHTML: true,
		interactive: true,
		appendTo: () => document.body,
		placement: "auto",
		theme: "kanji-chain",
		maxWidth: 560,
		trigger: "mouseenter focus click",
		hideOnClick: true,
		delay: [120, 80],
		content(reference) {
			const contentId = reference.dataset.tippyContentId;
			const template = contentId ? document.getElementById(contentId) : null;

			return template?.innerHTML || "Detalhes indisponíveis.";
		},
	});

	window.tippy.delegate(document.body, {
		target: ".new-item-indicator",
		appendTo: () => document.body,
		placement: "top",
		theme: "kanji-chain",
		maxWidth: 260,
		trigger: "mouseenter focus",
		delay: [100, 60],
		content(reference) {
			return reference.dataset.tippyContent || "Item novo";
		},
	});
}

function renderDailyStudyEstimate() {
	if (elements?.dailyStudyEstimate) {
		elements.dailyStudyEstimate.textContent = `Configuração atual: até ${state.expectedWords} palavras por sessão.`;
	}
}

function updateDailyStartState() {
	const dailyStartText = document.querySelector("#dailyStartText");

	if (!dailyStartText) {
		return;
	}

	if (state.isLoading) {
		dailyStartText.textContent = "Verificando o treino de hoje...";
		setStartOptionState(elements.startDailyButton, elements.dailyStartCard, {
			available: false,
			label: "Carregando diário...",
			stateName: "loading",
		});
		setStartOptionState(elements.startExtraButton, elements.extraStartCard, {
			available: false,
			label: "Carregando...",
			stateName: "loading",
		});
		return;
	}

	if (state.startedToday) {
		dailyStartText.textContent = "O treino diário de hoje foi concluído. A sessão extra está disponível.";
		setStartOptionState(elements.startDailyButton, elements.dailyStartCard, {
			available: false,
			label: "Diário concluído",
			stateName: "complete",
		});
		setStartOptionState(elements.startExtraButton, elements.extraStartCard, {
			available: true,
			label: "Fazer sessão extra",
			highlighted: true,
			stateName: "available",
		});
		return;
	}

	dailyStartText.textContent = "Você ainda não concluiu o treino de hoje.";
	setStartOptionState(elements.startDailyButton, elements.dailyStartCard, {
		available: true,
		label: "Começar diário",
		highlighted: true,
		stateName: "available",
	});
	setStartOptionState(elements.startExtraButton, elements.extraStartCard, {
		available: false,
		label: "Faça o diário primeiro",
		stateName: "locked",
	});
}

function setStartOptionState(button, card, options) {
	if (!button) {
		return;
	}

	const {
		available,
		label,
		highlighted = false,
		stateName,
	} = options;

	button.disabled = !available;
	button.textContent = label;
	button.classList.toggle("primary-button", available);
	button.classList.toggle("status-button", !available);

	for (const className of [
		"is-start-available",
		"is-start-locked",
		"is-start-complete",
		"is-start-loading",
	]) {
		button.classList.remove(className);
	}

	button.classList.add(`is-start-${stateName}`);

	if (card) {
		card.classList.toggle("primary-start", highlighted);
		card.classList.toggle("is-start-locked", stateName === "locked");
		card.classList.toggle("is-start-complete", stateName === "complete");
		card.classList.toggle("is-start-loading", stateName === "loading");
	}
}

function renderChainSelectionWithoutScroll(chainIndex) {
	const scrollX = window.scrollX;
	const scrollY = window.scrollY;
	document.activeElement?.blur?.();

	const nextIndex = Number(chainIndex);

	if (!Number.isInteger(nextIndex) || nextIndex < 0 || nextIndex >= state.chain.length) {
		return;
	}

	state.viewingIndex = nextIndex;
	renderCurrentView();
	renderChain();

	for (let i = 0; i < 3; i++) {
		requestAnimationFrame(() => window.scrollTo(scrollX, scrollY));
	}

	window.scrollTo(scrollX, scrollY);
}
