(() => {
  "use strict";

  const STORAGE_KEY = "ai-dev-flashcards-deck";
  const THEME_KEY = "ai-dev-flashcards-theme";
  const MAX_CARDS = 100;

  const DEFAULT_CARDS = [
    {
      question: "What is Claude Code?",
      answer: "Anthropic's CLI/agent that lets Claude read, edit, and run commands in your local project to help build and ship software.",
      difficulty: "easy",
    },
    {
      question: "What does `git init` do?",
      answer: "Creates a new, empty Git repository in the current directory so changes can start being tracked.",
      difficulty: "easy",
    },
    {
      question: "What is the difference between `git add` and `git commit`?",
      answer: "`git add` stages changes for the next snapshot; `git commit` saves the staged changes as a permanent point in history.",
      difficulty: "medium",
    },
    {
      question: "What is GitHub Pages?",
      answer: "A free hosting service that serves static files (HTML/CSS/JS) straight from a GitHub repository.",
      difficulty: "easy",
    },
    {
      question: "In VS Code, what does the Command Palette do?",
      answer: "Gives quick keyboard access to every editor command and action (default shortcut: Ctrl/Cmd+Shift+P).",
      difficulty: "medium",
    },
    {
      question: "Why prefer small, focused prompts when working with an AI coding agent?",
      answer: "They give the agent a clear, verifiable goal, making it easier to review the change and catch mistakes early.",
      difficulty: "hard",
    },
  ];

  function loadCards() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw).map(normalizeCard);
    } catch (err) {
      console.warn("Could not read saved deck, starting fresh.", err);
    }
    const seeded = DEFAULT_CARDS.map((c) => ({
      id: createId(),
      question: c.question,
      answer: c.answer,
      status: "unknown",
      difficulty: c.difficulty,
    }));
    saveCards(seeded);
    return seeded;
  }

  function normalizeCard(card) {
    return {
      ...card,
      difficulty: ["easy", "medium", "hard"].includes(card.difficulty) ? card.difficulty : "medium",
    };
  }

  function saveCards(cards) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
  }

  function createId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  let cards = loadCards();

  // ---- Element references ----

  const navManageBtn = document.getElementById("nav-manage");
  const navReviewBtn = document.getElementById("nav-review");
  const viewManage = document.getElementById("view-manage");
  const viewReview = document.getElementById("view-review");

  const cardForm = document.getElementById("card-form");
  const formTitle = document.getElementById("form-title");
  const questionInput = document.getElementById("question-input");
  const answerInput = document.getElementById("answer-input");
  const difficultyInput = document.getElementById("difficulty-input");
  const editingIdInput = document.getElementById("editing-id");
  const formSubmitBtn = document.getElementById("form-submit-btn");
  const formCancelBtn = document.getElementById("form-cancel-btn");

  const deckSummary = document.getElementById("deck-summary");
  const cardList = document.getElementById("card-list");
  const manageEmpty = document.getElementById("manage-empty");

  const filterUnknownCheckbox = document.getElementById("filter-unknown");
  const reviewProgress = document.getElementById("review-progress");
  const reviewStage = document.getElementById("review-stage");
  const reviewEmpty = document.getElementById("review-empty");
  const reviewStatusLabel = document.getElementById("review-status-label");
  const flashcard = document.getElementById("flashcard");
  const cardQuestionText = document.getElementById("card-question-text");
  const cardAnswerText = document.getElementById("card-answer-text");
  const btnStillLearning = document.getElementById("btn-still-learning");
  const btnKnown = document.getElementById("btn-known");
  const btnPrev = document.getElementById("btn-prev");
  const btnNext = document.getElementById("btn-next");
  const btnShuffle = document.getElementById("btn-shuffle");

  // ---- View switching ----

  let currentView = "manage";

  function showView(view) {
    currentView = view;
    const isManage = view === "manage";
    viewManage.hidden = !isManage;
    viewReview.hidden = isManage;
    navManageBtn.setAttribute("aria-pressed", String(isManage));
    navReviewBtn.setAttribute("aria-pressed", String(!isManage));

    if (isManage) {
      renderManage();
    } else {
      reviewIndex = 0;
      isFlipped = false;
      shuffledOrder = null;
      renderReview();
    }
  }

  navManageBtn.addEventListener("click", () => showView("manage"));
  navReviewBtn.addEventListener("click", () => showView("review"));

  // ---- Manage view: render ----

  function renderManage() {
    deckSummary.textContent = summaryText();
    updateAddAvailability();
    cardList.innerHTML = "";

    if (cards.length === 0) {
      manageEmpty.hidden = false;
      return;
    }
    manageEmpty.hidden = true;

    cards.forEach((card) => {
      cardList.appendChild(buildCardRow(card));
    });
  }

  function summaryText() {
    const knownCount = cards.filter((c) => c.status === "known").length;
    const total = cards.length;
    if (total === 0) return "0 cards";
    const base = `${total} card${total === 1 ? "" : "s"} — ${knownCount} known, ${total - knownCount} still learning`;
    return total >= MAX_CARDS ? `${base} (limit reached)` : base;
  }

  function updateAddAvailability() {
    const isEditing = Boolean(editingIdInput.value);
    const atLimit = cards.length >= MAX_CARDS;
    formSubmitBtn.disabled = atLimit && !isEditing;
  }

  function buildCardRow(card) {
    const li = document.createElement("li");
    li.className = `card-row difficulty-${card.difficulty}`;
    li.dataset.id = card.id;

    const top = document.createElement("div");
    top.className = "card-row-top";

    const textWrap = document.createElement("div");
    textWrap.className = "card-row-text";

    const q = document.createElement("p");
    q.className = "card-row-question";
    q.textContent = card.question;

    const a = document.createElement("p");
    a.className = "card-row-answer";
    a.textContent = card.answer;

    textWrap.appendChild(q);
    textWrap.appendChild(a);

    const badgeRow = document.createElement("div");
    badgeRow.className = "badge-row";

    const difficultyBadge = document.createElement("span");
    difficultyBadge.className = `status-badge difficulty-${card.difficulty}`;
    difficultyBadge.textContent = card.difficulty[0].toUpperCase() + card.difficulty.slice(1);

    const statusBadge = document.createElement("span");
    statusBadge.className = `status-badge ${card.status}`;
    statusBadge.textContent = card.status === "known" ? "Known" : "Still learning";

    badgeRow.appendChild(difficultyBadge);
    badgeRow.appendChild(statusBadge);

    top.appendChild(textWrap);
    top.appendChild(badgeRow);

    const actions = document.createElement("div");
    actions.className = "card-row-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "edit-btn";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => startEdit(card.id));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "delete-btn";
    deleteBtn.textContent = "Delete";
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
    const editingId = editingIdInput.value;
    if (editingId) {
      const card = cards.find((c) => c.id === editingId);
      if (card) {
        card.question = question;
        card.answer = answer;
        card.difficulty = difficulty;
      }
    } else {
      if (cards.length >= MAX_CARDS) {
        window.alert(`You've reached the ${MAX_CARDS}-card limit. Delete a card before adding a new one.`);
        return;
      }
      cards.push({ id: createId(), question, answer, status: "unknown", difficulty });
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
    editingIdInput.value = card.id;
    formTitle.textContent = "Edit card";
    formSubmitBtn.textContent = "Save Changes";
    formCancelBtn.hidden = false;
    updateAddAvailability();
    questionInput.focus();
  }

  function deleteCard(id) {
    const card = cards.find((c) => c.id === id);
    if (!card) return;
    const ok = window.confirm(`Delete this card?\n\n"${card.question}"`);
    if (!ok) return;

    cards = cards.filter((c) => c.id !== id);
    saveCards(cards);

    if (editingIdInput.value === id) resetForm();
    renderManage();
  }

  // ---- Review view ----

  let reviewIndex = 0;
  let isFlipped = false;
  let shuffledOrder = null;

  function getFilteredDeck() {
    return filterUnknownCheckbox.checked
      ? cards.filter((c) => c.status !== "known")
      : cards;
  }

  function getReviewDeck() {
    const filtered = getFilteredDeck();
    if (!shuffledOrder) return filtered;

    const byId = new Map(filtered.map((c) => [c.id, c]));
    const ordered = shuffledOrder.map((id) => byId.get(id)).filter(Boolean);
    const orderedIds = new Set(shuffledOrder);
    const extras = filtered.filter((c) => !orderedIds.has(c.id));
    return ordered.concat(extras);
  }

  function shuffleReviewDeck() {
    const ids = getFilteredDeck().map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    shuffledOrder = ids;
    reviewIndex = 0;
    isFlipped = false;
    renderReview();
  }

  function renderReview() {
    const deck = getReviewDeck();

    if (deck.length === 0) {
      reviewStage.hidden = true;
      reviewEmpty.hidden = false;
      reviewProgress.textContent = "";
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

    reviewStatusLabel.textContent = card.status === "known" ? "Known" : "Still learning";
    reviewStatusLabel.className = `status-badge review-status-label ${card.status}`;

    reviewProgress.textContent = `${reviewIndex + 1} / ${deck.length}`;
    btnPrev.disabled = reviewIndex === 0;
    btnNext.disabled = reviewIndex === deck.length - 1;
    btnShuffle.classList.toggle("active", Boolean(shuffledOrder));
  }

  function flipCard() {
    isFlipped = !isFlipped;
    flashcard.classList.toggle("flipped", isFlipped);
  }

  function markCurrent(status) {
    const deck = getReviewDeck();
    const card = deck[reviewIndex];
    if (!card) return;

    const stored = cards.find((c) => c.id === card.id);
    if (stored) stored.status = status;
    saveCards(cards);

    const newDeck = getReviewDeck();
    if (reviewIndex >= newDeck.length) {
      reviewIndex = Math.max(0, newDeck.length - 1);
    }
    isFlipped = false;
    renderReview();
  }

  function goPrev() {
    if (reviewIndex === 0) return;
    reviewIndex -= 1;
    isFlipped = false;
    renderReview();
  }

  function goNext() {
    const deck = getReviewDeck();
    if (reviewIndex >= deck.length - 1) return;
    reviewIndex += 1;
    isFlipped = false;
    renderReview();
  }

  flashcard.addEventListener("click", flipCard);
  flashcard.addEventListener("keydown", (event) => {
    if (event.code === "Space" || event.code === "Enter") {
      event.preventDefault();
      flipCard();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (currentView !== "review") return;
    if (event.code !== "Space") return;
    if (document.activeElement === filterUnknownCheckbox) return;
    event.preventDefault();
    flipCard();
  });

  btnKnown.addEventListener("click", () => markCurrent("known"));
  btnStillLearning.addEventListener("click", () => markCurrent("unknown"));
  btnPrev.addEventListener("click", goPrev);
  btnNext.addEventListener("click", goNext);
  btnShuffle.addEventListener("click", shuffleReviewDeck);

  filterUnknownCheckbox.addEventListener("change", () => {
    reviewIndex = 0;
    isFlipped = false;
    renderReview();
  });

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

  // ---- Init ----

  applyTheme(getTheme());
  renderManage();
  showView("manage");
})();
