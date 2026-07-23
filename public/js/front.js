const DEFAULT_STUDY_CONFIG = Object.freeze({
	kanjis: 5,
	words: 6,
});

const DEFAULT_STUDY_LIMITS = Object.freeze({
	kanjis: { min: 1, max: 10 },
	words: { min: 1, max: 12 },
});

const frontState = {
	config: { ...DEFAULT_STUDY_CONFIG },
	limits: {
		kanjis: { ...DEFAULT_STUDY_LIMITS.kanjis },
		words: { ...DEFAULT_STUDY_LIMITS.words },
	},
	settingsButton: null,
	settingsLoading: false,
	dailyStatus: null,
};

window.KanjiChainFront = {
	getStudyConfig() {
		return { ...frontState.config };
	},
	refreshDailyTrainingStatus,
};

document.addEventListener("DOMContentLoaded", initializeFront);
document.addEventListener("kanji:daily-status-changed", refreshDailyTrainingStatus);

async function initializeFront() {
	const sidebar = document.querySelector(".sidebar");
	const menu = sidebar?.querySelector(".menu");

	if (!sidebar || !menu) {
		return;
	}

	initializeMenuBehavior(menu);
	initializeStudySettings(menu);
	initializeDailyStatus(sidebar);

	await Promise.allSettled([
		loadStudyConfig(),
		refreshDailyTrainingStatus(),
	]);
}

function initializeMenuBehavior(menu) {
	const currentPath = normalizePath(window.location.pathname);

	for (const item of menu.querySelectorAll("a.menu-item[href]")) {
		const href = item.getAttribute("href");

		if (!href || href.startsWith("#")) {
			continue;
		}

		const itemPath = normalizePath(new URL(href, window.location.origin).pathname);
		item.classList.toggle("active", itemPath === currentPath);
	}

	menu.addEventListener("click", (event) => {
		const placeholder = event.target.closest('a.menu-item[href="#"]');

		if (placeholder) {
			event.preventDefault();
		}
	});
}

function normalizePath(pathname) {
	const normalized = String(pathname || "/").replace(/\/+$/, "");
	return normalized || "/";
}

function initializeStudySettings(menu) {
	let button = menu.querySelector("#openStudySettingsButton");

	if (!button) {
		button = document.createElement("button");
		button.id = "openStudySettingsButton";
		button.type = "button";
		button.className = "menu-item menu-button";
		button.innerHTML = `
			<span class="sidebar-ruby">
				<span class="sidebar-reading">せってい</span>
				<span class="sidebar-japanese">設定</span>
			</span>
			<strong>Configuração</strong>
		`;
		menu.append(button);
	}

	frontState.settingsButton = button;
	button.addEventListener("click", openStudySettings);
}

function initializeDailyStatus(sidebar) {
	sidebar.querySelector(".daily-limit")?.remove();

	let section = sidebar.querySelector(".daily-status");

	if (!section) {
		section = document.createElement("section");
		section.className = "daily-status is-loading";
		section.setAttribute("aria-live", "polite");
		section.innerHTML = `
			<p>Treino de hoje</p>
			<div class="daily-status-row">
				<span class="daily-status-dot" aria-hidden="true"></span>
				<strong class="daily-status-label">Verificando...</strong>
			</div>
			<small class="daily-status-detail">Consultando o estado da sessão diária.</small>
		`;
		sidebar.append(section);
	}

	frontState.dailyStatus = {
		section,
		label: section.querySelector(".daily-status-label"),
		detail: section.querySelector(".daily-status-detail"),
	};
}

async function loadStudyConfig() {
	try {
		const payload = await requestStudyConfig();
		applyStudyConfig(payload);
	} catch (error) {
		console.error(error);
	}
}

async function requestStudyConfig() {
	const response = await fetch("/kanji/config", {
		method: "GET",
		headers: {
			"Accept": "application/json",
		},
		credentials: "same-origin",
	});

	const payload = await response.json();

	if (!response.ok || payload?.error) {
		throw new Error(payload?.msg || "Não foi possível carregar a configuração de estudo.");
	}

	return payload;
}

async function saveStudyConfig(kanjis, words) {
	const response = await fetch("/kanji/config", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
		},
		credentials: "same-origin",
		body: JSON.stringify({ kanjis, words }),
	});

	const payload = await response.json();

	if (!response.ok || payload?.error) {
		throw new Error(payload?.msg || "Não foi possível salvar a configuração de estudo.");
	}

	return payload;
}

function applyStudyConfig(payload) {
	const config = payload?.config ?? payload;
	const kanjis = Number(config?.kanjis);
	const words = Number(config?.words);

	if (Number.isInteger(kanjis) && kanjis > 0) {
		frontState.config.kanjis = kanjis;
	}

	if (Number.isInteger(words) && words > 0) {
		frontState.config.words = words;
	}

	if (payload?.limits?.kanjis && payload?.limits?.words) {
		frontState.limits = {
			kanjis: { ...payload.limits.kanjis },
			words: { ...payload.limits.words },
		};
	}

	document.dispatchEvent(new CustomEvent("app:study-config-changed", {
		detail: {
			...frontState.config,
			expectedWords: frontState.config.kanjis * frontState.config.words,
		},
	}));
}

function getStudyEstimateText() {
	const { kanjis, words } = frontState.config;
	return `${kanjis} kanjis · ${words} por kanji · até ${kanjis * words} palavras`;
}

async function openStudySettings() {
	if (frontState.settingsLoading) {
		return;
	}

	frontState.settingsLoading = true;
	frontState.settingsButton.disabled = true;

	try {
		const payload = await requestStudyConfig();
		applyStudyConfig(payload);

		const result = await showStudySettingsModal();

		if (!result.isConfirmed || !result.value) {
			return;
		}

		applyStudyConfig(result.value);

		await Swal.fire({
			icon: "success",
			title: "Configuração salva",
			text: `A próxima corrente usará ${getStudyEstimateText()}.`,
			confirmButtonText: "Fechar",
		});
	} catch (error) {
		console.error(error);
		await Swal.fire({
			icon: "error",
			title: "Não foi possível abrir a configuração",
			text: error?.message || "Erro desconhecido.",
			confirmButtonText: "Fechar",
		});
	} finally {
		frontState.settingsLoading = false;
		frontState.settingsButton.disabled = false;
	}
}

function showStudySettingsModal() {
	const limits = frontState.limits;
	const current = frontState.config;

	return Swal.fire({
		title: "Configuração de estudo",
		html: `
			<div class="study-settings-form">
				<label class="study-setting-row">
					<span>
						<strong>Kanjis por sessão</strong>
						<small>Entre ${limits.kanjis.min} e ${limits.kanjis.max}</small>
					</span>
					<span class="study-stepper">
						<button type="button" data-setting="kanjis" data-step="-1" aria-label="Diminuir kanjis">−</button>
						<input id="studyKanjisInput" type="number" min="${limits.kanjis.min}" max="${limits.kanjis.max}" value="${current.kanjis}" />
						<button type="button" data-setting="kanjis" data-step="1" aria-label="Aumentar kanjis">+</button>
					</span>
				</label>

				<label class="study-setting-row">
					<span>
						<strong>Palavras por kanji</strong>
						<small>Entre ${limits.words.min} e ${limits.words.max}</small>
					</span>
					<span class="study-stepper">
						<button type="button" data-setting="words" data-step="-1" aria-label="Diminuir palavras">−</button>
						<input id="studyWordsInput" type="number" min="${limits.words.min}" max="${limits.words.max}" value="${current.words}" />
						<button type="button" data-setting="words" data-step="1" aria-label="Aumentar palavras">+</button>
					</span>
				</label>

				<div class="study-settings-estimate">
					<small>Estimativa da próxima sessão</small>
					<strong id="studySettingsEstimate"></strong>
				</div>

				<p class="study-settings-note">A alteração vale para a próxima corrente criada. Uma sessão já aberta continua igual.</p>
			</div>
		`,
		showCancelButton: true,
		confirmButtonText: "Salvar",
		cancelButtonText: "Cancelar",
		reverseButtons: true,
		focusConfirm: false,
		allowOutsideClick: () => !Swal.isLoading(),
		didOpen: setupStudySettingsControls,
		preConfirm: saveStudySettingsModal,
	});
}

function setupStudySettingsControls() {
	const popup = Swal.getPopup();
	const kanjisInput = popup.querySelector("#studyKanjisInput");
	const wordsInput = popup.querySelector("#studyWordsInput");
	const estimate = popup.querySelector("#studySettingsEstimate");

	const clampInput = (input, setting) => {
		const range = frontState.limits[setting];
		const value = Math.min(
			range.max,
			Math.max(range.min, Number(input.value) || range.min)
		);

		input.value = String(value);
	};

	const updateEstimate = () => {
		clampInput(kanjisInput, "kanjis");
		clampInput(wordsInput, "words");

		const kanjis = Number(kanjisInput.value);
		const words = Number(wordsInput.value);
		estimate.textContent = `${kanjis} × ${words} = até ${kanjis * words} palavras`;
	};

	popup.querySelectorAll("[data-setting][data-step]").forEach((button) => {
		button.addEventListener("click", () => {
			const setting = button.dataset.setting;
			const input = setting === "kanjis" ? kanjisInput : wordsInput;
			input.value = String(Number(input.value) + Number(button.dataset.step));
			updateEstimate();
		});
	});

	kanjisInput.addEventListener("input", updateEstimate);
	wordsInput.addEventListener("input", updateEstimate);
	updateEstimate();
}

async function saveStudySettingsModal() {
	const popup = Swal.getPopup();
	const kanjis = Number(popup.querySelector("#studyKanjisInput").value);
	const words = Number(popup.querySelector("#studyWordsInput").value);
	const limits = frontState.limits;

	if (
		!Number.isInteger(kanjis) ||
		kanjis < limits.kanjis.min ||
		kanjis > limits.kanjis.max
	) {
		Swal.showValidationMessage(`Escolha entre ${limits.kanjis.min} e ${limits.kanjis.max} kanjis.`);
		return false;
	}

	if (
		!Number.isInteger(words) ||
		words < limits.words.min ||
		words > limits.words.max
	) {
		Swal.showValidationMessage(`Escolha entre ${limits.words.min} e ${limits.words.max} palavras.`);
		return false;
	}

	Swal.showLoading();

	try {
		return await saveStudyConfig(kanjis, words);
	} catch (error) {
		Swal.hideLoading();
		Swal.showValidationMessage(error?.message || "Não foi possível salvar.");
		return false;
	}
}

async function refreshDailyTrainingStatus() {
	if (!frontState.dailyStatus) {
		return;
	}

	renderDailyStatus("loading");

	try {
		const payload = await requestDailySessionStatus();

		if (payload.completed_today) {
			renderDailyStatus("complete");
			return;
		}

		if (payload.session) {
			renderDailyStatus("active");
			return;
		}

		renderDailyStatus("pending");
	} catch (error) {
		console.error(error);
		renderDailyStatus("error");
	}
}

async function requestDailySessionStatus() {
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
		throw new Error(payload?.msg || "Não foi possível verificar o treino de hoje.");
	}

	return payload;
}

function renderDailyStatus(status) {
	const labels = {
		loading: {
			label: "Verificando...",
			detail: "Consultando o estado da sessão diária.",
		},
		pending: {
			label: "Ainda não realizado",
			detail: "O treino diário continua pendente.",
		},
		active: {
			label: "Em andamento",
			detail: "Existe uma sessão aberta que ainda não foi concluída.",
		},
		complete: {
			label: "Concluído hoje",
			detail: "O treino diário de hoje já foi finalizado.",
		},
		error: {
			label: "Estado indisponível",
			detail: "Não foi possível verificar o treino agora.",
		},
	};

	const content = labels[status] ?? labels.error;
	frontState.dailyStatus.section.className = `daily-status is-${status}`;
	frontState.dailyStatus.label.textContent = content.label;
	frontState.dailyStatus.detail.textContent = content.detail;
}
