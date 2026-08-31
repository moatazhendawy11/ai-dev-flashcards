(() => {
  "use strict";

  const STORAGE_KEY = "ai-dev-flashcards-deck";
  const STATS_KEY = "ai-dev-flashcards-stats";
  const THEME_KEY = "ai-dev-flashcards-theme";
  const MAX_CARDS = 100;
  const DEFAULT_EASE = 2.5;
  const MIN_EASE = 1.3;
  const MASTERED_INTERVAL_DAYS = 21;

  // ---- Date helpers ----

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  // "Today" follows the user's local calendar day. All arithmetic on date
  // strings below is done via Date.UTC so it never drifts across timezones
  // or DST transitions (mixing local-time parsing with toISOString() output
  // previously caused off-by-one-day bugs depending on the system's UTC offset).
  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function addDays(dateStr, days) {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + days);
    return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
  }

  function daysBetween(fromStr, toStr) {
    const [fy, fm, fd] = fromStr.split("-").map(Number);
    const [ty, tm, td] = toStr.split("-").map(Number);
    const from = Date.UTC(fy, fm - 1, fd);
    const to = Date.UTC(ty, tm - 1, td);
    return Math.round((to - from) / 86400000);
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[ch]));
  }

  // ---- Card data model ----

  const DEFAULT_CARDS = [
    {
      question: "What is Claude Code?",
      answer: "Anthropic's CLI/agent that lets Claude read, edit, and run commands in your local project to help build and ship software.",
      difficulty: "easy",
      deck: "Claude Code",
    },
    {
      question: "What does `git init` do?",
      answer: "Creates a new, empty Git repository in the current directory so changes can start being tracked.",
      difficulty: "easy",
      deck: "Git",
    },
    {
      question: "What is the difference between `git add` and `git commit`?",
      answer: "`git add` stages changes for the next snapshot; `git commit` saves the staged changes as a permanent point in history.",
      difficulty: "medium",
      deck: "Git",
    },
    {
      question: "What is GitHub Pages?",
      answer: "A free hosting service that serves static files (HTML/CSS/JS) straight from a GitHub repository.",
      difficulty: "easy",
      deck: "GitHub",
    },
    {
      question: "In VS Code, what does the Command Palette do?",
      answer: "Gives quick keyboard access to every editor command and action (default shortcut: Ctrl/Cmd+Shift+P).",
      difficulty: "medium",
      deck: "VS Code",
    },
    {
      question: "Why prefer small, focused prompts when working with an AI coding agent?",
      answer: "They give the agent a clear, verifiable goal, making it easier to review the change and catch mistakes early.",
      difficulty: "hard",
      deck: "AI Workflow",
    },
  ];

  function createId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function normalizeCard(card) {
    const difficulty = ["easy", "medium", "hard"].includes(card.difficulty) ? card.difficulty : "medium";
    const deck = typeof card.deck === "string" && card.deck.trim() ? card.deck.trim() : "General";

    let sr = card.sr;
    const srCoreValid = sr && typeof sr.ease === "number" && typeof sr.interval === "number"
      && typeof sr.reps === "number" && typeof sr.due === "string";
    if (!srCoreValid) {
      sr = card.status === "known"
        ? { ease: DEFAULT_EASE, interval: MASTERED_INTERVAL_DAYS, reps: 2, due: todayStr(), totalReviews: 2 }
        : { ease: DEFAULT_EASE, interval: 0, reps: 0, due: todayStr(), totalReviews: 0 };
    } else if (typeof sr.totalReviews !== "number") {
      // Upgrade an SR object that predates the totalReviews field without
      // discarding its actual scheduling progress.
      sr = { ...sr, totalReviews: sr.reps > 0 ? sr.reps : (sr.interval > 0 ? 1 : 0) };
    }

    return {
      id: card.id || createId(),
      question: card.question || "",
      answer: card.answer || "",
      difficulty,
      deck,
      sr,
    };
  }

  function loadCards() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const migrated = JSON.parse(raw).map(normalizeCard);
        saveCards(migrated);
        return migrated;
      }
    } catch (err) {
      console.warn("Could not read saved deck, starting fresh.", err);
    }
    const seeded = DEFAULT_CARDS.map((c) => normalizeCard({
      id: createId(), question: c.question, answer: c.answer, difficulty: c.difficulty, deck: c.deck,
    }));
    saveCards(seeded);
    return seeded;
  }

  function saveCards(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  // ---- Spaced repetition (SM-2) ----

  function scheduleReview(card, quality) {
    const sr = card.sr;
    sr.totalReviews = (sr.totalReviews || 0) + 1;
    if (quality < 3) {
      sr.reps = 0;
      sr.interval = 1;
    } else {
      if (sr.reps === 0) sr.interval = 1;
      else if (sr.reps === 1) sr.interval = 6;
      else sr.interval = Math.round(sr.interval * sr.ease);
      sr.reps += 1;
    }
    sr.ease = Math.max(MIN_EASE, sr.ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
    sr.due = addDays(todayStr(), sr.interval);
  }

  function srState(card) {
    if (!card.sr.totalReviews) return "new";
    if (card.sr.interval >= MASTERED_INTERVAL_DAYS) return "mastered";
    return "learning";
  }

  function srBadgeClass(state) {
    if (state === "mastered") return "known";
    if (state === "learning") return "unknown";
    return "new";
  }

  function srBadgeText(state) {
    if (state === "mastered") return "Mastered";
    if (state === "learning") return "Learning";
    return "New";
  }

  function isDue(card) {
    return card.sr.due <= todayStr();
  }

  function dueLabel(card) {
    const diffDays = daysBetween(todayStr(), card.sr.due);
    if (diffDays < 0) return `Overdue ${-diffDays}d`;
    if (diffDays === 0) return "Due today";
    return `Due in ${diffDays}d`;
  }

  // ---- Stats ----

  function loadStats() {
    try {
      const raw = localStorage.getItem(STATS_KEY);
      if (raw) return JSON.parse(raw);
    } catch (err) {
      console.warn("Could not read stats, starting fresh.", err);
    }
    return { log: {} };
  }

  function saveStats() {
    localStorage.setItem(STATS_KEY, JSON.stringify(statsData));
  }

  function recordReviewStat(correct) {
    const day = todayStr();
    if (!statsData.log[day]) statsData.log[day] = { total: 0, correct: 0 };
    statsData.log[day].total += 1;
    if (correct) statsData.log[day].correct += 1;
    saveStats();
  }

  function computeStreak() {
    let streak = 0;
    let cursor = todayStr();
    if (!statsData.log[cursor]) cursor = addDays(cursor, -1);
    while (statsData.log[cursor]) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  function last7DaysAccuracy() {
    let total = 0;
    let correct = 0;
    let day = todayStr();
    for (let i = 0; i < 7; i++) {
      const entry = statsData.log[day];
      if (entry) {
        total += entry.total;
        correct += entry.correct;
      }
      day = addDays(day, -1);
    }
    return total === 0 ? null : Math.round((correct / total) * 100);
  }

  let cards = loadCards();
  let statsData = loadStats();

  // ---- Element references ----

  const navManageBtn = document.getElementById("nav-manage");
  const navReviewBtn = document.getElementById("nav-review");
  const navStatsBtn = document.getElementById("nav-stats");
  const viewManage = document.getElementById("view-manage");
  const viewReview = document.getElementById("view-review");
  const viewStats = document.getElementById("view-stats");

  const cardForm = document.getElementById("card-form");
  const formTitle = document.getElementById("form-title");
  const questionInput = document.getElementById("question-input");
  const answerInput = document.getElementById("answer-input");
  const difficultyInput = document.getElementById("difficulty-input");
  const deckInput = document.getElementById("deck-input");
  const deckOptions = document.getElementById("deck-options");
  const editingIdInput = document.getElementById("editing-id");
  const formSubmitBtn = document.getElementById("form-submit-btn");
  const formCancelBtn = document.getElementById("form-cancel-btn");

  const bulkInput = document.getElementById("bulk-input");
  const bulkAddBtn = document.getElementById("bulk-add-btn");
  const bulkAddResult = document.getElementById("bulk-add-result");

  const deckSummary = document.getElementById("deck-summary");
  const searchInput = document.getElementById("search-input");
  const deckFilterSelect = document.getElementById("deck-filter");
  const sortSelect = document.getElementById("sort-select");
  const cardList = document.getElementById("card-list");
  const manageEmpty = document.getElementById("manage-empty");
  const manageNoResults = document.getElementById("manage-no-results");

  const exportBtn = document.getElementById("export-btn");
  const importInput = document.getElementById("import-input");

  const reviewDeckFilter = document.getElementById("review-deck-filter");
  const filterDueCheckbox = document.getElementById("filter-due");
  const reviewProgress = document.getElementById("review-progress");
  const reviewStage = document.getElementById("review-stage");
  const reviewEmpty = document.getElementById("review-empty");
  const reviewEmptyText = document.getElementById("review-empty-text");
  const btnReviewAnyway = document.getElementById("btn-review-anyway");
  const reviewStatusLabel = document.getElementById("review-status-label");
  const flashcard = document.getElementById("flashcard");
  const cardQuestionText = document.getElementById("card-question-text");
  const cardAnswerText = document.getElementById("card-answer-text");
  const btnStillLearning = document.getElementById("btn-still-learning");
  const btnKnown = document.getElementById("btn-known");
  const btnPrev = document.getElementById("btn-prev");
  const btnNext = document.getElementById("btn-next");
  const btnShuffle = document.getElementById("btn-shuffle");
  const flipHint = document.getElementById("flip-hint");
  const typeAnswerToggle = document.getElementById("type-answer-toggle");
  const typeAnswerForm = document.getElementById("type-answer-form");
  const typeAnswerInput = document.getElementById("type-answer-input");
  const yourAnswerBlock = document.getElementById("your-answer-block");
  const yourAnswerText = document.getElementById("your-answer-text");

  const statReviewedToday = document.getElementById("stat-reviewed-today");
  const statStreak = document.getElementById("stat-streak");
  const statAccuracy = document.getElementById("stat-accuracy");
  const statNew = document.getElementById("stat-new");
  const statLearning = document.getElementById("stat-learning");
  const statMastered = document.getElementById("stat-mastered");
  const statDue = document.getElementById("stat-due");
  const statsChart = document.getElementById("stats-chart");

  const announcer = document.getElementById("sr-announcer");
  const undoToast = document.getElementById("undo-toast");
  const undoToastText = document.getElementById("undo-toast-text");
  const undoToastBtn = document.getElementById("undo-toast-btn");

  function announce(message) {
    announcer.textContent = "";
    requestAnimationFrame(() => {
      announcer.textContent = message;
    });
  }

  // ---- View switching ----

  let currentView = "manage";

  function showView(view) {
    currentView = view;
    viewManage.hidden = view !== "manage";
    viewReview.hidden = view !== "review";
    viewStats.hidden = view !== "stats";
    navManageBtn.setAttribute("aria-pressed", String(view === "manage"));
    navReviewBtn.setAttribute("aria-pressed", String(view === "review"));
    navStatsBtn.setAttribute("aria-pressed", String(view === "stats"));

    if (view === "manage") {
      renderManage();
      viewManage.focus({ preventScroll: true });
    } else if (view === "review") {
      reviewIndex = 0;
      isFlipped = false;
      shuffledOrder = null;
      resetTypedAnswer();
      renderReview();
      viewReview.focus({ preventScroll: true });
    } else {
      renderStats();
      viewStats.focus({ preventScroll: true });
    }
  }

  navManageBtn.addEventListener("click", () => showView("manage"));
  navReviewBtn.addEventListener("click", () => showView("review"));
  navStatsBtn.addEventListener("click", () => showView("stats"));

  // ---- Deck options (datalist + filter selects) ----

  function getDeckNames() {
    return [...new Set(cards.map((c) => c.deck))].sort((a, b) => a.localeCompare(b));
  }

  function refreshDeckOptions() {
    const decks = getDeckNames();
    deckOptions.innerHTML = decks.map((d) => `<option value="${escapeHtml(d)}"></option>`).join("");

    [deckFilterSelect, reviewDeckFilter].forEach((select) => {
      const current = select.value;
      select.innerHTML = '<option value="">All decks</option>'
        + decks.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("");
      if (decks.includes(current)) select.value = current;
    });
  }

  // ---- Manage view: render ----

  function getManageDisplayList() {
    const search = searchInput.value.trim().toLowerCase();
    const deckVal = deckFilterSelect.value;

    let list = cards.filter((c) => {
      if (deckVal && c.deck !== deckVal) return false;
      if (search && !(c.question + " " + c.answer).toLowerCase().includes(search)) return false;
      return true;
    });

    const sortVal = sortSelect.value;
    if (sortVal === "difficulty") {
      const order = { easy: 0, medium: 1, hard: 2 };
      list = [...list].sort((a, b) => order[a.difficulty] - order[b.difficulty]);
    } else if (sortVal === "due") {
      list = [...list].sort((a, b) => a.sr.due.localeCompare(b.sr.due));
    } else if (sortVal === "alpha") {
      list = [...list].sort((a, b) => a.question.localeCompare(b.question));
    }
    return list;
  }

  function renderManage() {
    refreshDeckOptions();
    deckSummary.textContent = summaryText();
    updateAddAvailability();

    const displayList = getManageDisplayList();
    cardList.innerHTML = "";
    manageEmpty.hidden = cards.length !== 0;
    manageNoResults.hidden = !(cards.length !== 0 && displayList.length === 0);

    displayList.forEach((card) => cardList.appendChild(buildCardRow(card)));
  }

  function summaryText() {
    const total = cards.length;
    if (total === 0) return "0 cards";
    const mastered = cards.filter((c) => srState(c) === "mastered").length;
    const due = cards.filter(isDue).length;
    const base = `${total} card${total === 1 ? "" : "s"} — ${mastered} mastered, ${due} due now`;
    return total >= MAX_CARDS ? `${base} (limit reached)` : base;
  }

  function updateAddAvailability() {
    const isEditing = Boolean(editingIdInput.value);
    const atLimit = cards.length >= MAX_CARDS;
    formSubmitBtn.disabled = atLimit && !isEditing;
    bulkAddBtn.disabled = atLimit;
  }

  function buildCardRow(card) {
    const li = document.createElement("li");
    li.className = `card-row difficulty-${card.difficulty}`;
    li.dataset.id = card.id;

    const top = document.createElement("div");
    top.className = "card-row-top";

    const textWrap = document.createElement("div");
    textWrap.className = "card-row-text";

    const deckLabel = document.createElement("span");
    deckLabel.className = "card-row-deck";
    deckLabel.textContent = card.deck;

    const q = document.createElement("p");
    q.className = "card-row-question";
    q.textContent = card.question;

    const a = document.createElement("p");
    a.className = "card-row-answer";
    a.textContent = card.answer;

    textWrap.appendChild(deckLabel);
    textWrap.appendChild(q);
    textWrap.appendChild(a);

    const badgeRow = document.createElement("div");
    badgeRow.className = "badge-row";

    const difficultyBadge = document.createElement("span");
    difficultyBadge.className = `status-badge difficulty-${card.difficulty}`;
    difficultyBadge.textContent = card.difficulty[0].toUpperCase() + card.difficulty.slice(1);

    const state = srState(card);
    const statusBadge = document.createElement("span");
    statusBadge.className = `status-badge ${srBadgeClass(state)}`;
    statusBadge.textContent = srBadgeText(state);

    const due = document.createElement("span");
    due.className = "due-label";
    due.textContent = dueLabel(card);

    badgeRow.appendChild(difficultyBadge);
    badgeRow.appendChild(statusBadge);
    badgeRow.appendChild(due);

    top.appendChild(textWrap);
    top.appendChild(badgeRow);

    const actions = document.createElement("div");
    actions.className = "card-row-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "edit-btn";
    editBtn.textContent = "Edit";
    editBtn.setAttribute("aria-label", `Edit card: ${card.question}`);
    editBtn.addEventListener("click", () => startEdit(card.id));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "delete-btn";
    deleteBtn.textContent = "Delete";
    deleteBtn.setAttribute("aria-label", `Delete card: ${card.question}`);
    deleteBtn.addEventListener("click", () => deleteCard(card.id));

    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);

    li.appendChild(top);
    li.appendChild(actions);
    return li;
  }

  // ---- Manage view: add / edit / delete ----

  cardForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const question = questionInput.value.trim();
    const answer = answerInput.value.trim();
    if (!question || !answer) return;

    const difficulty = difficultyInput.value;
    const deck = deckInput.value.trim() || "General";
    const editingId = editingIdInput.value;

    if (editingId) {
      const card = cards.find((c) => c.id === editingId);
      if (card) {
        card.question = question;
        card.answer = answer;
        card.difficulty = difficulty;
        card.deck = deck;
      }
    } else {
      if (cards.length >= MAX_CARDS) {
        window.alert(`You've reached the ${MAX_CARDS}-card limit. Delete a card before adding a new one.`);
        return;
      }
      cards.push(normalizeCard({ id: createId(), question, answer, difficulty, deck }));
    }

    saveCards(cards);
    resetForm();
    renderManage();
  });

  formCancelBtn.addEventListener("click", resetForm);

  function resetForm() {
    cardForm.reset();
    editingIdInput.value = "";
    difficultyInput.value = "medium";
    deckInput.value = "";
    formTitle.textContent = "Add a new card";
    formSubmitBtn.textContent = "Add Card";
    formCancelBtn.hidden = true;
    updateAddAvailability();
  }

  function startEdit(id) {
    const card = cards.find((c) => c.id === id);
    if (!card) return;
    questionInput.value = card.question;
    answerInput.value = card.answer;
    difficultyInput.value = card.difficulty;
    deckInput.value = card.deck;
    editingIdInput.value = card.id;
    formTitle.textContent = "Edit card";
    formSubmitBtn.textContent = "Save Changes";
    formCancelBtn.hidden = false;
    updateAddAvailability();
    questionInput.focus();
  }

  let undoTimer = null;

  function showUndoToast(message, onUndo) {
    clearTimeout(undoTimer);
    undoToastText.textContent = message;
    undoToast.hidden = false;
    undoToastBtn.onclick = () => {
      onUndo();
      hideUndoToast();
    };
    undoTimer = setTimeout(hideUndoToast, 6000);
  }

  function hideUndoToast() {
    undoToast.hidden = true;
    clearTimeout(undoTimer);
    undoToastBtn.onclick = null;
  }

  function truncate(str, max) {
    return str.length > max ? str.slice(0, max - 1) + "…" : str;
  }

  function deleteCard(id) {
    const index = cards.findIndex((c) => c.id === id);
    if (index === -1) return;
    const [removed] = cards.splice(index, 1);
    saveCards(cards);

    if (editingIdInput.value === id) resetForm();
    renderManage();
    announce(`Card deleted: ${removed.question}`);

    showUndoToast(`Deleted "${truncate(removed.question, 40)}"`, () => {
      cards.splice(index, 0, removed);
      saveCards(cards);
      renderManage();
      announce("Deletion undone");
    });
  }

  // ---- Bulk add ----

  bulkAddBtn.addEventListener("click", () => {
    const lines = bulkInput.value.split("\n").map((l) => l.trim()).filter(Boolean);
    let added = 0;
    let skipped = 0;
    let hitLimit = false;

    for (const line of lines) {
      if (cards.length >= MAX_CARDS) {
        hitLimit = true;
        break;
      }
      const sepIndex = line.indexOf("|");
      if (sepIndex === -1) {
        skipped++;
        continue;
      }
      const question = line.slice(0, sepIndex).trim();
      const answer = line.slice(sepIndex + 1).trim();
      if (!question || !answer) {
        skipped++;
        continue;
      }
      cards.push(normalizeCard({
        id: createId(), question, answer, difficulty: "medium", deck: deckFilterSelect.value || "General",
      }));
      added++;
    }

    saveCards(cards);
    bulkInput.value = "";
    renderManage();

    bulkAddResult.hidden = false;
    let msg = `Added ${added} card${added === 1 ? "" : "s"}.`;
    if (skipped) msg += ` Skipped ${skipped} malformed line${skipped === 1 ? "" : "s"} (missing "|").`;
    if (hitLimit) msg += ` Stopped at the ${MAX_CARDS}-card limit.`;
    bulkAddResult.textContent = msg;
    announce(msg);
  });

  // ---- Export / import ----

  exportBtn.addEventListener("click", () => {
    const payload = { version: 1, exportedAt: new Date().toISOString(), cards };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ai-dev-flashcards-${todayStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  function importCardsFromJsonText(text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      window.alert("That file isn't valid JSON.");
      return;
    }

    const importedCards = Array.isArray(parsed) ? parsed : Array.isArray(parsed.cards) ? parsed.cards : null;
    if (!importedCards) {
      window.alert("That file doesn't look like a flashcards export.");
      return;
    }

    const valid = importedCards.filter((c) => c && typeof c.question === "string" && typeof c.answer === "string");
    if (valid.length === 0) {
      window.alert("No valid cards found in that file.");
      return;
    }

    const replace = window.confirm(
      `Import ${valid.length} card(s).\n\nClick OK to REPLACE your current deck, or Cancel to MERGE into it.`
    );
    const normalized = valid.map((c) => normalizeCard({ ...c, id: createId() }));

    if (replace) {
      cards = normalized.slice(0, MAX_CARDS);
    } else {
      const room = Math.max(0, MAX_CARDS - cards.length);
      cards = cards.concat(normalized.slice(0, room));
    }

    saveCards(cards);
    renderManage();
    announce(replace ? "Deck replaced from import" : "Cards merged from import");
  }

  importInput.addEventListener("change", () => {
    const file = importInput.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      importCardsFromJsonText(String(reader.result));
      importInput.value = "";
    };
    reader.readAsText(file);
  });

  // ---- Manage view: search / sort / filter ----

  searchInput.addEventListener("input", renderManage);
  deckFilterSelect.addEventListener("change", renderManage);
  sortSelect.addEventListener("change", renderManage);

  // ---- Review view ----

  let reviewIndex = 0;
  let isFlipped = false;
  let shuffledOrder = null;

  function resetTypedAnswer() {
    typeAnswerInput.value = "";
    yourAnswerBlock.hidden = true;
    yourAnswerText.textContent = "";
  }

  function getReviewBaseDeck() {
    const deckVal = reviewDeckFilter.value;
    let list = deckVal ? cards.filter((c) => c.deck === deckVal) : cards.slice();
    if (filterDueCheckbox.checked) {
      list = list.filter(isDue).sort((a, b) => a.sr.due.localeCompare(b.sr.due));
    }
    return list;
  }

  function getReviewDeck() {
    const filtered = getReviewBaseDeck();
    if (!shuffledOrder) return filtered;

    const byId = new Map(filtered.map((c) => [c.id, c]));
    const ordered = shuffledOrder.map((id) => byId.get(id)).filter(Boolean);
    const orderedIds = new Set(shuffledOrder);
    const extras = filtered.filter((c) => !orderedIds.has(c.id));
    return ordered.concat(extras);
  }

  function shuffleReviewDeck() {
    const ids = getReviewBaseDeck().map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    shuffledOrder = ids;
    reviewIndex = 0;
    isFlipped = false;
    resetTypedAnswer();
    renderReview();
    announce("Deck shuffled");
  }

  function renderReview() {
    const deck = getReviewDeck();

    if (deck.length === 0) {
      reviewStage.hidden = true;
      reviewEmpty.hidden = false;
      reviewProgress.textContent = "";

      const deckVal = reviewDeckFilter.value;
      const ignoringDue = deckVal ? cards.filter((c) => c.deck === deckVal) : cards;
      const hasCardsIgnoringDue = ignoringDue.length > 0;
      const dueOnly = filterDueCheckbox.checked;

      if (dueOnly && hasCardsIgnoringDue) {
        reviewEmptyText.textContent = "Nothing due right now — nice work! Come back later, or review anyway.";
        btnReviewAnyway.hidden = false;
      } else {
        reviewEmptyText.textContent = `No cards to review${deckVal ? ` in "${deckVal}"` : ""}. Add some cards first!`;
        btnReviewAnyway.hidden = true;
      }
      return;
    }

    if (reviewIndex >= deck.length) reviewIndex = deck.length - 1;
    if (reviewIndex < 0) reviewIndex = 0;

    reviewStage.hidden = false;
    reviewEmpty.hidden = true;

    const card = deck[reviewIndex];
    cardQuestionText.textContent = card.question;
    cardAnswerText.textContent = card.answer;
    flashcard.className = `flashcard difficulty-${card.difficulty}`;
    flashcard.classList.toggle("flipped", isFlipped);

    const state = srState(card);
    reviewStatusLabel.textContent = srBadgeText(state);
    reviewStatusLabel.className = `status-badge review-status-label ${srBadgeClass(state)}`;

    reviewProgress.textContent = `${reviewIndex + 1} / ${deck.length}`;
    btnPrev.disabled = reviewIndex === 0;
    btnNext.disabled = reviewIndex === deck.length - 1;
    btnShuffle.classList.toggle("active", Boolean(shuffledOrder));

    const typingMode = typeAnswerToggle.checked;
    flipHint.hidden = typingMode;
    typeAnswerForm.hidden = !typingMode;
  }

  function flipCard() {
    isFlipped = !isFlipped;
    flashcard.classList.toggle("flipped", isFlipped);
    announce(isFlipped ? "Showing answer" : "Showing question");
  }

  function markCurrent(quality) {
    const deck = getReviewDeck();
    const card = deck[reviewIndex];
    if (!card) return;

    const stored = cards.find((c) => c.id === card.id);
    if (stored) {
      scheduleReview(stored, quality);
      saveCards(cards);
      recordReviewStat(quality >= 3);
    }

    const newDeck = getReviewDeck();
    if (reviewIndex >= newDeck.length) reviewIndex = Math.max(0, newDeck.length - 1);
    isFlipped = false;
    resetTypedAnswer();
    renderReview();
    announce(quality >= 3 ? "Marked known" : "Marked still learning");
  }

  function goPrev() {
    if (reviewIndex === 0) return;
    reviewIndex -= 1;
    isFlipped = false;
    resetTypedAnswer();
    renderReview();
  }

  function goNext() {
    const deck = getReviewDeck();
    if (reviewIndex >= deck.length - 1) return;
    reviewIndex += 1;
    isFlipped = false;
    resetTypedAnswer();
    renderReview();
  }

  function checkTypedAnswer(event) {
    if (event) event.preventDefault();
    const value = typeAnswerInput.value.trim();
    if (!value) return;
    yourAnswerText.textContent = value;
    yourAnswerBlock.hidden = false;
    if (!isFlipped) flipCard();
  }

  typeAnswerForm.addEventListener("submit", checkTypedAnswer);

  typeAnswerToggle.addEventListener("change", () => {
    resetTypedAnswer();
    renderReview();
  });

  flashcard.addEventListener("click", flipCard);

  document.addEventListener("keydown", (event) => {
    if (currentView !== "review") return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
    if ((event.code === "Space" || event.code === "Enter") && tag === "BUTTON") return;

    switch (event.code) {
      case "Space":
      case "Enter":
        event.preventDefault();
        flipCard();
        break;
      case "ArrowRight":
      case "KeyN":
        event.preventDefault();
        goNext();
        break;
      case "ArrowLeft":
      case "KeyP":
        event.preventDefault();
        goPrev();
        break;
      case "KeyK":
      case "ArrowUp":
        event.preventDefault();
        markCurrent(5);
        break;
      case "KeyS":
      case "ArrowDown":
        event.preventDefault();
        markCurrent(2);
        break;
      default:
        break;
    }
  });

  btnKnown.addEventListener("click", () => markCurrent(5));
  btnStillLearning.addEventListener("click", () => markCurrent(2));
  btnPrev.addEventListener("click", goPrev);
  btnNext.addEventListener("click", goNext);
  btnShuffle.addEventListener("click", shuffleReviewDeck);

  btnReviewAnyway.addEventListener("click", () => {
    filterDueCheckbox.checked = false;
    reviewIndex = 0;
    isFlipped = false;
    renderReview();
  });

  filterDueCheckbox.addEventListener("change", () => {
    reviewIndex = 0;
    isFlipped = false;
    resetTypedAnswer();
    renderReview();
  });

  reviewDeckFilter.addEventListener("change", () => {
    shuffledOrder = null;
    reviewIndex = 0;
    isFlipped = false;
    resetTypedAnswer();
    renderReview();
  });

  // ---- Stats view ----

  function renderStats() {
    const today = todayStr();
    statReviewedToday.textContent = String((statsData.log[today] && statsData.log[today].total) || 0);
    statStreak.textContent = String(computeStreak());
    const acc = last7DaysAccuracy();
    statAccuracy.textContent = acc === null ? "—" : `${acc}%`;

    statNew.textContent = String(cards.filter((c) => srState(c) === "new").length);
    statLearning.textContent = String(cards.filter((c) => srState(c) === "learning").length);
    statMastered.textContent = String(cards.filter((c) => srState(c) === "mastered").length);
    statDue.textContent = String(cards.filter(isDue).length);

    const days = [];
    let cursor = today;
    for (let i = 0; i < 7; i++) {
      days.unshift(cursor);
      cursor = addDays(cursor, -1);
    }
    const maxTotal = Math.max(1, ...days.map((d) => (statsData.log[d] ? statsData.log[d].total : 0)));

    statsChart.innerHTML = "";
    days.forEach((d) => {
      const entry = statsData.log[d];
      const total = entry ? entry.total : 0;

      const bar = document.createElement("div");
      bar.className = "chart-bar";
      bar.title = `${d}: ${total} review${total === 1 ? "" : "s"}`;

      const fill = document.createElement("div");
      fill.className = "chart-bar-fill";
      fill.style.height = total === 0 ? "3px" : `${Math.max(8, (total / maxTotal) * 100)}%`;
      bar.appendChild(fill);

      const label = document.createElement("span");
      label.className = "chart-bar-label";
      label.textContent = new Date(d + "T00:00:00").toLocaleDateString(undefined, { weekday: "narrow" });
      bar.appendChild(label);

      statsChart.appendChild(bar);
    });
  }

  // ---- Theme (light/dark) ----

  const themeToggle = document.getElementById("theme-toggle");

  function getTheme() {
    return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    themeToggle.textContent = theme === "light" ? "☾" : "☀";
    themeToggle.setAttribute(
      "aria-label",
      theme === "light" ? "Switch to dark theme" : "Switch to light theme"
    );
  }

  themeToggle.addEventListener("click", () => {
    const next = getTheme() === "light" ? "dark" : "light";
    applyTheme(next);
    localStorage.setItem(THEME_KEY, next);
  });

  // ---- Offline support (PWA) ----

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("service-worker.js").catch((err) => {
        console.warn("Service worker registration failed:", err);
      });
    });
  }

  // ---- Init ----

  applyTheme(getTheme());
  renderManage();
  showView("manage");
})();
