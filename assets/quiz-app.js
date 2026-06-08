(function (global) {
  var Engine = global.FDQ.Engine;
  var DataLayer = global.FDQ.DataLayer;

  var STORAGE_KEY = "fdq_state_v1";
  var SESSION_KEY = "fdq_session_v1";
  var URL_PARAM = "step";
  var STEP_EMAIL = "email";
  var STEP_RESULTS = "results";

  // --- Fast path to purchase: archetype → product bundle ---
  var ARCHETYPE_BUNDLES = {
    picky_eater_parent: {
      headline: "Your kid's routine should be easier than this.",
      sub: "You want your kid to actually eat well, but mealtime is a negotiation every day.",
      items: [
        { handle: "kids-enrichment-vitamin", title: "The \"No Junk\"™ Kids' Multi" },
        { handle: "kids-belly-biotic", title: "Kids' 3-in-1 Pre+ Post+ Probiotic" }
      ]
    },
    whole_family_buyer: {
      headline: "One routine the whole family will actually keep.",
      sub: "You've trusted us with the kids. Here's the simplest routine for everyone.",
      items: [
        { handle: "kids-tlc-starter-pack", title: "Kids' TLC Starter Pack" },
        { handle: "kids-enrichment-vitamin", title: "The \"No Junk\"™ Kids' Multi" },
        { handle: "womens-supercharge-vitamin", title: "The \"No Junk\"™ Women's Multi" }
      ]
    },
    teen_support: {
      headline: "Mood, focus, growth — covered.",
      sub: "Built for teens who want to feel like themselves on a regular Tuesday.",
      items: [
        { handle: "teens-kickstart-vitamin", title: "The \"No Junk\"™ Teens' Multi" },
        { handle: "teens-daily-focus", title: "Teens' Daily Focus Brain Support" },
        { handle: "teens-gut-sustainer", title: "Teens' 3-in-1 Pre+ Post+ Probiotic" }
      ]
    },
    toddler_support: {
      headline: "Gentle, clean, parent-approved.",
      sub: "A first vitamin you can actually feel good about giving them.",
      items: [
        { handle: "the-no-junk-toddlers-multivitamin", title: "The \"No Junk\"™ Toddlers' Multi" },
        { handle: "toddlers-3-in-1-probiotic", title: "Toddlers' 3-in-1 Pre+ Post+ Probiotic" }
      ]
    },
    self_care_women: {
      headline: "Your turn.",
      sub: "Same standards we set for the kids — pointed at you.",
      items: [
        { handle: "womens-supercharge-vitamin", title: "The \"No Junk\"™ Women's Multi" },
        { handle: "womens-good-gut", title: "Women's 3-in-1 Pre+ Post+ Probiotic" }
      ]
    }
  };

  // --- Returning visitor state ---
  var HERO_IMG_DEFAULT = "https://firstday.com/cdn/shop/articles/image_11_1.png?v=1771256967&width=3000";
  var HERO_VARIANTS = {
    new:               { h: "Find your family's vitamin routine in under 2 minutes.", s: "Real recommendations based on your family, your goals, and your daily reality.", img: HERO_IMG_DEFAULT, alt: "First Day vitamins" },
    returning_idle:    { h: "Welcome back. Ready to find your routine?", s: "Three quick questions and we'll send your plan.", img: "https://images.unsplash.com/photo-1758598737810-7489fde716af?w=1400&q=80&fit=crop", alt: "A parent and child sharing a relaxed moment together" },
    returning_partial: { h: "Pick up where you left off.", s: "You're {pct}% of the way there. Two more taps and you're done.", img: "https://images.unsplash.com/photo-1557176278-3326a3193580?w=1400&q=80&fit=crop", alt: "A parent and child walking forward together on the shore" },
    completed:         { h: "Here's the routine we matched you to.", s: "Want to tweak it? Retake the quiz any time." }
  };

  function getVisitorState() {
    var stored = safeParse(localStorage.getItem(STORAGE_KEY), null);
    if (!stored) return "new";
    if (stored.completed) return "completed";
    if (stored.answers && Object.keys(stored.answers).length) return "returning_partial";
    return "returning_idle";
  }

  global.getVisitorState = getVisitorState;

  global.fdqResetDemo = function () {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem("fdq_seen_landing");
    sessionStorage.removeItem(SESSION_KEY);
    window.location.replace(window.location.pathname);
  };

  function nowIso() {
    return new Date().toISOString();
  }

  function uid() {
    return "fdq_" + Date.now() + "_" + Math.random().toString(16).slice(2, 8);
  }

  function safeParse(text, fallback) {
    try {
      return JSON.parse(text);
    } catch (e) {
      return fallback;
    }
  }

  function getStoredState() {
    return safeParse(localStorage.getItem(STORAGE_KEY), null);
  }

  function setStoredState(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function getSessionId() {
    var current = sessionStorage.getItem(SESSION_KEY);
    if (current) return current;
    var created = uid();
    sessionStorage.setItem(SESSION_KEY, created);
    return created;
  }

  function addBundleToCart(archetype, dl, redirectTo) {
    var bundle = ARCHETYPE_BUNDLES[archetype];
    if (!bundle) return;
    var dest = redirectTo || "/cart";

    dl.trackEvent("fast_path_clicked", { archetype: archetype, items: bundle.items, sessionId: getSessionId() });

    var fetches = bundle.items.map(function (item) {
      return fetch("/products/" + item.handle + ".js")
        .then(function (res) { return res.json(); })
        .then(function (product) {
          return { id: product.variants[0].id, quantity: 1 };
        });
    });

    Promise.all(fetches)
      .then(function (items) {
        return fetch("/cart/add.js", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({
            items: items,
            attributes: { source: "firstday-quiz", archetype: archetype, sessionId: getSessionId() }
          })
        });
      })
      .then(function (res) {
        if (!res.ok) {
          dl.trackEvent("fast_path_error", { archetype: archetype, status: res.status });
          alert("Couldn't add to cart. Try the View product links below.");
          return;
        }
        dl.trackEvent("fast_path_added", { archetype: archetype });
        window.location.href = dest;
      })
      .catch(function () {
        window.location.href = "/products/" + bundle.items[0].handle;
      });
  }

  function initDynamicHero(root) {
    var state = getVisitorState();
    var hero = HERO_VARIANTS[state] || HERO_VARIANTS["new"];
    var host = root.querySelector("[data-fdq-hero]");
    if (!host) return;

    var pct = 0;
    try {
      var s = safeParse(localStorage.getItem(STORAGE_KEY), null);
      if (s && s.answers) pct = Math.round((Object.keys(s.answers).length / 7) * 100);
    } catch (e) { /* noop */ }

    var headlineEl = host.querySelector("[data-hero-headline]");
    var subEl = host.querySelector("[data-hero-sub]");
    if (headlineEl) headlineEl.textContent = hero.h.replace("{pct}", pct);
    if (subEl) subEl.textContent = hero.s.replace("{pct}", pct);
  }

  function loadUiConfig(root) {
    var script = root.querySelector('script[id^="QuizUiConfig-"]');
    if (!script) return null;
    return safeParse(script.textContent, null);
  }

  function QuizApp(root) {
    this.root = root;
    this.contentEl = root.querySelector("[data-quiz-content]");
    this.progressEl = root.querySelector("[data-quiz-progress]");
    this.stageEl = root.querySelector("[data-quiz-stage]");
    this.pipelineWrapEl = root.querySelector("[data-pipeline-wrap]");
    this.pipelineEl = root.querySelector("[data-pipeline-logs]");
    this.toggleDemoEl = root.querySelector("[data-toggle-demo]");
    this.data = null;
    this.ui = null;
    this.state = null;
    this._urlReady = false;
    this._suppressUrlPush = false;
    this.dl = new DataLayer(this.pipelineEl, {
      sessionId: getSessionId(),
      debug: root.getAttribute("data-debug-pipeline") === "true"
    });
  }

  QuizApp.prototype.loadQuizConfig = function () {
    var url = this.root.getAttribute("data-quiz-config-url");
    if (!url) return Promise.reject(new Error("Missing data-quiz-config-url"));
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error("Failed to load quiz config (" + res.status + ")");
      return res.json();
    });
  };

  QuizApp.prototype.init = function () {
    var self = this;
    this.ui = loadUiConfig(this.root);
    initDynamicHero(this.root);

    this.loadQuizConfig()
      .then(function (json) {
        self.data = Engine.mergeUiOverrides(Engine.normalizeQuizData(json), self.ui);
        if (!self.data.questions.length) {
          throw new Error("quiz-data.json has no questions.");
        }
        self.applyHeaderUi();
        self.bootstrapState();
        self.bindGlobalEvents();
        self.render();
      })
      .catch(function (err) {
        self.contentEl.innerHTML =
          '<div class="fdq-error">Could not load quiz. ' +
          (err && err.message ? err.message : "Unknown error") +
          "</div>";
      });
  };

  QuizApp.prototype.applyHeaderUi = function () {
    if (!this.ui || !this.ui.header) return;
    var eyebrow = this.root.querySelector("[data-ui-eyebrow]");
    var heading = this.root.querySelector("[data-ui-heading]");
    var subheading = this.root.querySelector("[data-ui-subheading]");
    if (eyebrow && this.ui.header.eyebrow) eyebrow.textContent = this.ui.header.eyebrow;
    if (heading && this.ui.header.heading) heading.textContent = this.ui.header.heading;
    if (subheading && this.ui.header.subheading) subheading.textContent = this.ui.header.subheading;
  };

  QuizApp.prototype.getFirstQuestionId = function (mode) {
    var quizMode = mode || (this.state && this.state.mode) || "full";
    var visible = Engine.getVisibleQuestions(
      this.data.questions,
      this.data.shortVariantQuestions,
      quizMode
    );
    return visible.length ? visible[0].id : this.data.questions[0].id;
  };

  QuizApp.prototype.createFreshState = function () {
    var shortVariantEligible = !!localStorage.getItem("fdq_seen_landing");
    var mode = shortVariantEligible ? "short" : "full";
    return {
      quizId: this.data.meta.quizId,
      sessionId: this.dl.sessionId,
      inProgress: false,
      completed: false,
      purchased: false,
      view: "landing",
      currentQuestionId: this.getFirstQuestionId(mode),
      answers: {},
      score: Engine.emptyScoreMap(),
      email: "",
      teaserUnlocked: false,
      mode: mode,
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
  };

  QuizApp.prototype.getUrlStep = function () {
    return new URL(window.location.href).searchParams.get(URL_PARAM);
  };

  QuizApp.prototype.stepFromState = function () {
    if (this.state.view === "landing") return "start";
    if (this.state.view === "email_gate") return STEP_EMAIL;
    if (this.state.view === "result" || this.state.view === "return_offer") return STEP_RESULTS;
    return this.state.currentQuestionId || this.getFirstQuestionId();
  };

  QuizApp.prototype.isValidStep = function (step) {
    if (!step) return false;
    if (step === "start") return true;
    if (step === STEP_EMAIL) return true;
    if (step === STEP_RESULTS) return !!(this.state && this.state.completed);
    return !!this.getQuestionById(step);
  };

  QuizApp.prototype.applyUrlStep = function (step) {
    if (step === "start") {
      this.state.view = "landing";
      this.state.inProgress = false;
      this.persist();
      return;
    }

    if (step === STEP_RESULTS) {
      if (!this.state.completed) {
        step = this.state.currentQuestionId || this.getFirstQuestionId();
      } else {
        this.state.view = this.state.purchased ? "return_offer" : "result";
        this.persist();
        return;
      }
    }

    if (step === STEP_EMAIL) {
      this.state.view = "email_gate";
      this.state.inProgress = true;
      this.persist();
      return;
    }

    if (!this.getQuestionById(step)) {
      step = this.getFirstQuestionId();
    }

    this.state.view = "question";
    this.state.currentQuestionId = step;
    if (!this.state.completed) {
      this.state.inProgress = true;
    }
    this.persist();
  };

  QuizApp.prototype.syncUrl = function (replace) {
    if (!this._urlReady || this._suppressUrlPush) return;

    var step = this.stepFromState();
    var url = new URL(window.location.href);
    url.searchParams.set(URL_PARAM, step);

    var state = { fdqStep: step };
    if (replace) {
      history.replaceState(state, "", url.toString());
    } else {
      history.pushState(state, "", url.toString());
    }
  };

  QuizApp.prototype.recalculateScores = function () {
    this.state.score = Engine.computeScoresFromAnswers(this.data.questions, this.state.answers);
  };

  QuizApp.prototype.bootstrapState = function () {
    this._initialVisitorState = getVisitorState();
    var existing = getStoredState();
    var urlStep = this.getUrlStep();

    if (existing && existing.completed && !existing.purchased) {
      this.state = existing;
      if (urlStep === STEP_RESULTS || !urlStep) {
        this.state.view = "return_offer";
        return;
      }
      if (this.getQuestionById(urlStep)) {
        this.state.completed = false;
        this.state.inProgress = true;
        this.state.view = "question";
        this.state.currentQuestionId = urlStep;
        this.persist();
        return;
      }
      this.state.view = "return_offer";
      return;
    }

    if (existing && existing.inProgress && !existing.completed) {
      this.state = existing;
      this._showResumeBanner = true;
      var isNewSession = existing.sessionId !== getSessionId();
      if (isNewSession && !urlStep) {
        this.state.view = "landing";
        this.state._resumeAfterLanding = true;
        return;
      }
      if (urlStep && this.isValidStep(urlStep)) {
        this.applyUrlStep(urlStep);
      } else if (!this.getQuestionById(this.state.currentQuestionId)) {
        this.state.currentQuestionId = this.getFirstQuestionId();
      }
      return;
    }

    this.state = this.createFreshState();
    localStorage.setItem("fdq_seen_landing", "1");

    if (urlStep && this.isValidStep(urlStep)) {
      this.applyUrlStep(urlStep);
    } else if (urlStep === STEP_EMAIL) {
      this.applyUrlStep(STEP_EMAIL);
    }

    this.persist();
  };

  QuizApp.prototype.persist = function () {
    this.state.updatedAt = nowIso();
    setStoredState(this.state);
  };

  QuizApp.prototype.bindGlobalEvents = function () {
    var self = this;

    this.root.addEventListener("click", function (e) {
      var choiceEl = e.target.closest("[data-choice-id]");
      if (choiceEl) {
        self.handleChoice(choiceEl);
        return;
      }
      var nextMulti = e.target.closest("[data-action='multi-next']");
      if (nextMulti) {
        self.handleMultiNext(nextMulti);
        return;
      }
      var goStep = e.target.closest("[data-action='go-step']");
      if (goStep) {
        e.preventDefault();
        self.applyUrlStep(goStep.getAttribute("data-step"));
        self.render(true);
        return;
      }

      var beginShort = e.target.closest("[data-action='begin-quiz-short']");
      if (beginShort) {
        e.preventDefault();
        self.state.mode = "short";
        self.state.view = "question";
        self.state.inProgress = true;
        self.state.currentQuestionId = self.getFirstQuestionId("short");
        self.state.sessionId = self.dl.sessionId;
        self.persist();
        self.render(true);
        return;
      }

      var begin = e.target.closest("[data-action='begin-quiz']");
      if (begin) {
        e.preventDefault();
        self.state.view = "question";
        self.state.inProgress = true;
        if (!self.state._resumeAfterLanding) {
          self.state.mode = "full";
          self.state.currentQuestionId = self.getFirstQuestionId("full");
        }
        delete self.state._resumeAfterLanding;
        self.state.sessionId = self.dl.sessionId;
        self.persist();
        self.render(true);
        return;
      }

      var restart = e.target.closest("[data-action='restart'], [data-action='start-over']");
      if (restart) {
        e.preventDefault();
        self.startOver();
      }
    });

    this._onPopState = function () {
      var step = self.getUrlStep() || (history.state && history.state.fdqStep);
      if (!step || !self.state) return;
      self._suppressUrlPush = true;
      self.applyUrlStep(step);
      self.render();
      self._suppressUrlPush = false;
    };
    window.addEventListener("popstate", this._onPopState);

    this.root.addEventListener("submit", function (e) {
      var gate = e.target.closest("[data-email-gate-form]");
      if (!gate) return;
      e.preventDefault();
      self.handleEmailGateSubmit(gate);
    });

    if (this.toggleDemoEl && this.pipelineWrapEl) {
      this.toggleDemoEl.addEventListener("click", function () {
        self.pipelineWrapEl.classList.toggle("is-open");
        self.toggleDemoEl.classList.toggle("is-active");
        self.toggleDemoEl.textContent = self.pipelineWrapEl.classList.contains("is-open")
          ? "Hide Demo Pipeline"
          : "Show Demo Pipeline";
      });
    }
  };

  QuizApp.prototype.getQuestionById = function (id) {
    return Engine.getQuestionById(this.data.questions, id);
  };

  QuizApp.prototype.getVisibleQuestions = function () {
    return Engine.getVisibleQuestions(
      this.data.questions,
      this.data.shortVariantQuestions,
      this.state.mode
    );
  };

  QuizApp.prototype.progress = function () {
    var questions = this.getVisibleQuestions();
    var ids = questions.map(function (q) {
      return q.id;
    });
    var idx = ids.indexOf(this.state.currentQuestionId);
    return {
      current: idx === -1 ? questions.length : idx + 1,
      total: questions.length
    };
  };

  QuizApp.prototype.handleChoice = function (el) {
    var questionId = el.getAttribute("data-question-id");
    var choiceId = el.getAttribute("data-choice-id");
    var question = this.getQuestionById(questionId);
    if (!question) return;

    if (question.type === "multi_select") {
      el.classList.toggle("is-selected");
      return;
    }

    var selectedChoice = question.choices.find(function (c) {
      return c.id === choiceId;
    });
    if (!selectedChoice) return;

    this.applyChoice(question, [selectedChoice]);
    this.advance(selectedChoice.next);
  };

  QuizApp.prototype.handleMultiNext = function (buttonEl) {
    var questionId = buttonEl.getAttribute("data-question-id");
    var question = this.getQuestionById(questionId);
    if (!question) return;

    var selectedEls = this.root.querySelectorAll(
      "[data-question-id='" + questionId + "'][data-choice-id].is-selected"
    );
    if (!selectedEls.length) return;
    if (question.maxSelect && selectedEls.length > question.maxSelect) return;

    var picked = [];
    for (var i = 0; i < selectedEls.length; i += 1) {
      var id = selectedEls[i].getAttribute("data-choice-id");
      var match = question.choices.find(function (c) {
        return c.id === id;
      });
      if (match) picked.push(match);
    }
    if (!picked.length) return;

    this.applyChoice(question, picked);
    this.advance(picked[0].next);
  };

  QuizApp.prototype.applyChoice = function (question, selectedChoices) {
    this.state.answers[question.id] = selectedChoices.map(function (c) {
      return c.id;
    });

    this.recalculateScores();

    this.dl.trackEvent("quiz_answered", {
      quizId: this.state.quizId,
      sessionId: this.state.sessionId,
      questionId: question.id,
      selected: this.state.answers[question.id],
      scoreSnapshot: this.state.score
    });
    this.persist();
  };

  QuizApp.prototype.advance = function (nextStep) {
    if (this.state.mode === "short") {
      nextStep = this._resolveShortNext(nextStep);
    }

    if (nextStep === "email_gate") {
      this.state.view = "email_gate";
      this.persist();
      this.render(true);
      return;
    }
    if (nextStep === "results") {
      this.state.completed = true;
      this.state.inProgress = false;
      this.state.resultArchetype = this.getTopArchetype();
      this.state.view = "result";
      this.persist();
      this.render(true);
      return;
    }
    this.state.currentQuestionId = nextStep;
    this.state.view = "question";
    this.persist();
    this.render(true);
  };

  QuizApp.prototype._resolveShortNext = function (nextStep) {
    var shortIds = this.data.shortVariantQuestions || [];
    if (nextStep === "results") return "results";
    if (nextStep === "email_gate") return "results";
    if (shortIds.indexOf(nextStep) > -1) return nextStep;
    var currentIdx = shortIds.indexOf(this.state.currentQuestionId);
    if (currentIdx > -1 && currentIdx < shortIds.length - 1) {
      return shortIds[currentIdx + 1];
    }
    return "results";
  };

  QuizApp.prototype.getTopArchetype = function () {
    return Engine.getTopArchetype(this.state.score);
  };

  QuizApp.prototype.handleEmailGateSubmit = function (form) {
    var emailInput = form.querySelector("input[name='contact[email]']");
    var firstNameInput = form.querySelector("input[name='contact[first_name]']");
    var acceptsInput = form.querySelector("input[name='contact[accepts_marketing]']");
    if (!emailInput || !emailInput.value) return;

    var archetype = this.getTopArchetype();
    var email = emailInput.value.trim();
    var firstName = firstNameInput ? firstNameInput.value.trim() : "";
    var optIn = !!(acceptsInput && acceptsInput.checked);

    var nextStep = (this.data.emailGate && this.data.emailGate.nextStep) || null;
    if (nextStep && this.state.mode === "short") {
      nextStep = this._resolveShortNext(nextStep);
    }

    this.state.email = email;
    this.state.teaserUnlocked = true;

    if (nextStep && nextStep !== "results") {
      this.state.currentQuestionId = nextStep;
      this.state.view = "question";
    } else {
      this.state.completed = true;
      this.state.inProgress = false;
      this.state.resultArchetype = archetype;
      this.state.view = "result";
    }

    this.dl.captureEmail({
      email: email,
      firstName: firstName,
      acceptsMarketing: optIn,
      archetype: archetype
    });
    this.dl.updateProfile({
      email: email,
      quiz_id: this.state.quizId,
      quiz_mode: this.state.mode,
      quiz_score: this.state.score,
      quiz_completed_at: nowIso()
    });
    this.dl.trackEvent("quiz_completed", {
      email: email,
      archetype: archetype,
      answers: this.state.answers
    });
    this.dl.assignToFlow("first-day-quiz-followup", {
      email: email,
      archetype: archetype
    });

    // Klaviyo identify + event (public API, no secret needed)
    if (global._learnq) {
      global._learnq.push(["identify", {
        $email: email, $first_name: firstName,
        archetype: archetype, source: "firstday-quiz"
      }]);
      global._learnq.push(["track", "Completed Quiz", {
        archetype: archetype, answers: this.state.answers, sessionId: this.state.sessionId
      }]);
    }

    // Tag the Shopify customer with archetype
    var tagInput = form.querySelector("input[name='contact[tags]']");
    if (tagInput) {
      tagInput.value += ",archetype:" + archetype + ",optin:" + (optIn ? "yes" : "no");
    }

    if (nextStep) {
      // Mid-quiz gate: submit form data in background, then continue quiz
      var formData = new FormData(form);
      fetch(form.action, { method: "POST", body: formData }).catch(function () {});
      this.persist();
      this.render(true);
    } else {
      // End-of-quiz gate: submit form normally (navigates to Shopify contact)
      this.persist();
      form.submit();
    }
  };

  QuizApp.prototype.startOver = function () {
    localStorage.removeItem(STORAGE_KEY);
    this.state = this.createFreshState();
    localStorage.setItem("fdq_seen_landing", "1");
    this.state.currentQuestionId = this.getFirstQuestionId();
    this.state.view = "landing";
    this.state.inProgress = false;
    this.state.completed = false;
    this.state.purchased = false;
    this.state.answers = {};
    this.state.score = Engine.emptyScoreMap();
    this.state.email = "";
    this.state.teaserUnlocked = false;
    delete this.state.resultArchetype;
    this.persist();
    this._suppressUrlPush = true;
    this.syncUrl(true);
    this._suppressUrlPush = false;
    this.render(true);

    this.dl.trackEvent("quiz_started_over", {
      quizId: this.state.quizId,
      sessionId: this.state.sessionId
    });
  };

  QuizApp.prototype.renderNav = function () {
    var nav = this.root.querySelector("[data-quiz-nav]");
    if (!nav) return;

    if (this.state.view === "landing" || this.state.view === "result") {
      nav.innerHTML = "";
      nav.hidden = true;
      return;
    }

    var showStartOver =
      this.state.view === "question" ||
      this.state.view === "email_gate" ||
      this.state.view === "return_offer";

    if (showStartOver) {
      nav.innerHTML =
        '<button type="button" class="fdq-link" data-action="start-over">Start over</button>';
      nav.hidden = false;
      return;
    }

    nav.innerHTML = "";
    nav.hidden = true;
  };

  QuizApp.prototype.renderLanding = function () {
    this.stageEl.textContent = "";
    var isResume = !!this.state._resumeAfterLanding;
    var isReturningIdle = !isResume && this._initialVisitorState === "returning_idle";

    var heroState = isReturningIdle ? "returning_idle" : (isResume ? "returning_partial" : "new");
    var hero = HERO_VARIANTS[heroState] || HERO_VARIANTS["new"];
    var heroImg = hero.img || HERO_IMG_DEFAULT;
    var heroAlt = hero.alt || "First Day vitamins";
    var imgTag = '<img class="fdq-landing__hero-img" src="' + heroImg + '" alt="' + heroAlt + '" width="1200" height="630" decoding="async" />';

    if (isReturningIdle && this.data.landingVariants && this.data.landingVariants.returningIdle) {
      var rv = this.data.landingVariants.returningIdle;
      var headlineEl = this.root.querySelector("[data-hero-headline]");
      var subEl = this.root.querySelector("[data-hero-sub]");
      if (headlineEl) headlineEl.textContent = rv.heading;
      if (subEl) subEl.textContent = rv.subheading;

      this.contentEl.innerHTML =
        '<div class="fdq-landing">' +
        imgTag +
        '<button type="button" class="btn fdq-cta fdq-landing__cta" data-action="begin-quiz-short">' + (rv.shortCtaLabel || 'Try the 3-question version') + '</button>' +
        '<button type="button" class="btn btn--soft fdq-landing__cta" data-action="begin-quiz">' + (rv.fullCtaLabel || 'Take the full quiz') + '</button>' +
        '</div>';
      return;
    }

    var ctaLabel = isResume ? "Continue where I left off" : "Take the quiz";
    this.contentEl.innerHTML =
      '<div class="fdq-landing">' +
      imgTag +
      '<button type="button" class="btn fdq-cta fdq-landing__cta" data-action="begin-quiz">' + ctaLabel + '</button>' +
      '</div>';
  };

  QuizApp.prototype.renderProgress = function () {
    if (this.state.view !== "question") {
      this.progressEl.innerHTML = "";
      this.stageEl.textContent = "";
      return;
    }
    var progress = this.progress();
    this.progressEl.innerHTML =
      '<div class="fdq-progress-track"><span style="width:' +
      Math.round((progress.current / progress.total) * 100) +
      '%"></span></div><div class="fdq-progress-copy">Question ' +
      progress.current +
      " of " +
      progress.total +
      "</div>";
  };

  QuizApp.prototype.renderQuestion = function () {
    var question = this.getQuestionById(this.state.currentQuestionId);
    if (!question) {
      this.contentEl.innerHTML = '<div class="fdq-error">Question not found.</div>';
      return;
    }
    this.stageEl.textContent = this.state.mode === "short" ? "Short Quiz" : "Full Quiz";

    var isSelfPath = this.state.answers.q1 && this.state.answers.q1.indexOf("q1_myself") > -1;
    var title = (isSelfPath && question.selfPath && question.selfPath.title) || question.title;

    var html = "";
    if (this._showResumeBanner) {
      html += '<div class="fdq-resume-banner">Welcome back — we saved your progress.</div>';
      this._showResumeBanner = false;
    }

    html +=
      '<div class="fdq-question-wrap"><h2>' +
      title +
      "</h2>" +
      (question.subtitle ? "<p>" + question.subtitle + "</p>" : "") +
      '<div class="fdq-choice-grid fdq-type-' +
      question.type +
      '">';

    for (var i = 0; i < question.choices.length; i += 1) {
      var c = question.choices[i];
      var label = c.label;
      if (isSelfPath && question.selfPath && question.selfPath.choiceOverrides && question.selfPath.choiceOverrides[c.id]) {
        label = question.selfPath.choiceOverrides[c.id].label;
      }
      html +=
        '<button type="button" class="fdq-choice" data-question-id="' +
        question.id +
        '" data-choice-id="' +
        c.id +
        '">';
      if (c.image) html += '<img src="' + c.image + '" alt="' + label + '"/>';
      if (c.icon) html += '<span class="fdq-choice-icon">' + c.icon + "</span>";
      html += '<span class="fdq-choice-label">' + label + "</span></button>";
    }

    html += "</div>";
    if (question.type === "multi_select") {
      html +=
        '<div class="fdq-multi-actions"><button type="button" class="btn fdq-cta" data-action="multi-next" data-question-id="' +
        question.id +
        '">Continue</button></div>';
    }
    html += "</div>";
    html += this.renderQuestionNavActions(question.id);
    this.contentEl.innerHTML = html;
    this.restoreMultiSelectState(question);
  };

  QuizApp.prototype.renderQuestionNavActions = function (questionId) {
    var visible = this.getVisibleQuestions();
    var idx = -1;
    for (var i = 0; i < visible.length; i += 1) {
      if (visible[i].id === questionId) idx = i;
    }
    var html = '<div class="fdq-question-nav">';
    if (idx > 0) {
      html +=
        '<button type="button" class="fdq-link" data-action="go-step" data-step="' +
        visible[idx - 1].id +
        '">Back</button>';
    }
    html += "</div>";
    return html;
  };

  QuizApp.prototype.restoreMultiSelectState = function (question) {
    if (question.type !== "multi_select") return;
    var selected = this.state.answers[question.id] || [];
    for (var i = 0; i < selected.length; i += 1) {
      var el = this.contentEl.querySelector('[data-choice-id="' + selected[i] + '"]');
      if (el) el.classList.add("is-selected");
    }
  };

  QuizApp.prototype.renderEmailGate = function () {
    var top = this.getTopArchetype();
    var result = this.data.results[top] || {};
    var gate = this.data.emailGate || {};
    var teaser =
      result.teaser ||
      gate.teaserFallback ||
      "We'll send your routine plus tips our nutrition team actually uses with their own kids.";
    var incentive = gate.incentive || "";

    this.stageEl.textContent = "Almost done";

    var blurredPreview = "";
    if (gate.showBlurredPreview) {
      var products = Engine.resolveProducts(result, this.data.products);
      blurredPreview = '<div class="fdq-gate-preview">';
      blurredPreview += '<p class="fdq-gate-preview__headline">' + (result.headline || "Your personalized plan") + '</p>';
      blurredPreview += '<div class="fdq-gate-preview__cards">';
      for (var i = 0; i < products.length; i += 1) {
        blurredPreview += '<div class="fdq-gate-preview__card">' + products[i].title + '</div>';
      }
      blurredPreview += '</div></div>';
    }

    this.contentEl.innerHTML =
      '<div class="fdq-email-gate">' +
      blurredPreview +
      '<h2>' +
      (gate.heading || "Want your plan in your inbox?") +
      '</h2><p class="fdq-teaser">' +
      teaser +
      '</p>' +
      (incentive ? '<p class="fdq-gate-incentive">Unlock <strong>' + incentive + '</strong> when you enter your email.</p>' : '') +
      '<form method="post" action="/contact#contact_form" accept-charset="UTF-8" class="fdq-form" data-email-gate-form>' +
      '<input type="hidden" name="form_type" value="customer">' +
      '<input type="hidden" name="utf8" value="✓">' +
      '<input type="hidden" name="contact[tags]" value="first-day-quiz,quiz-prototype">' +
      '<input type="hidden" name="contact[note]" value="First Day quiz lead">' +
      '<input type="text" name="contact[first_name]" placeholder="First name" required>' +
      '<input type="email" name="contact[email]" placeholder="Email" required>' +
      '<label class="fdq-email__consent"><input type="checkbox" name="contact[accepts_marketing]" value="true" checked>' +
      '<span>Yes, send me my plan + occasional family-wellness tips. <a href="/policies/privacy-policy">Privacy</a></span></label>' +
      '<button class="btn fdq-cta" type="submit">' +
      (gate.buttonLabel || "See my full results") +
      '</button>' +
      '<p class="fdq-email__proof">' + (gate.proof || "Joining 1,000,000+ families.") + '</p>' +
      '</form><div class="fdq-nav-inline">' +
      '<button type="button" class="fdq-link" data-action="start-over">Start over</button>' +
      "</div></div>";
  };

  QuizApp.prototype.renderResult = function (returning) {
    var self = this;
    var archetype = this.state.resultArchetype || this.getTopArchetype();
    var result = this.data.results[archetype] || {};
    var archetypeCopy = this.data.archetypes[archetype] || {};
    var bundle = ARCHETYPE_BUNDLES[archetype] || {};
    var products = Engine.resolveProducts(result, this.data.products);
    var description = result.description || archetypeCopy.description || "";
    var offer = (this.ui && this.ui.returnOffer) || {};

    this.stageEl.textContent = "";

    var eyebrow = returning
      ? "Welcome back — here's the routine we saved for you"
      : "Here's what we'd recommend for your family";

    var html =
      '<div class="fdq-result">' +
      '<p class="fdq-eyebrow">' + eyebrow + '</p>' +
      '<h2 class="fdq-result__title">' +
      (bundle.headline || result.headline || "Your personalized plan") +
      '</h2><p class="fdq-result__sub">' +
      (bundle.sub || description) +
      "</p><div class='fdq-result__bundle'>";

    for (var i = 0; i < products.length; i += 1) {
      var p = products[i];
      var img = p.image
        ? '<img src="' + p.image + '" alt="' + p.title + '">'
        : '<div class="fdq-product-card__placeholder"></div>';
      html +=
        '<article class="fdq-reco">' +
        '<a href="/products/' + p.handle + '" class="fdq-reco__media">' + img + '</a>' +
        '<h3 class="fdq-reco__title"><a href="/products/' + p.handle + '">' + p.title + '</a></h3>' +
        (p.whyThisFits ? '<p class="fdq-reco__why">' + p.whyThisFits + '</p>' : '') +
        '<p class="fdq-reco__desc">' + (p.subtitle || "") + '</p>' +
        "</article>";
    }

    html += "</div>";

    var q7Answer = this.state.answers['q7'] || [];
    var isSubscriber = q7Answer.indexOf('q7_subscribe') > -1;

    html += '<div class="fdq-result__cta">' +
      '<button type="button" class="btn btn--primary fdq-fast-path" data-archetype="' + archetype + '">' +
      (isSubscriber ? 'Subscribe & checkout' : 'Add my routine to cart') +
      '</button>' +
      '<button type="button" class="btn btn--soft fdq-save-for-later" data-action="go-step" data-step="email">Email me this plan instead</button>' +
      '</div>';

    if (returning) {
      html +=
        '<div class="fdq-return-reviews">' +
        '<h3 class="fdq-return-reviews__heading">What families are saying</h3>' +
        '<div class="fdq-return-reviews__grid">' +
        '<blockquote class="fdq-review">' +
          '<div class="fdq-review__stars">★★★★★</div>' +
          '<p>"My picky 6-year-old actually asks for these every morning. That never happened with the gummy brands."</p>' +
          '<cite>— Sarah M., verified buyer</cite>' +
        '</blockquote>' +
        '<blockquote class="fdq-review">' +
          '<div class="fdq-review__stars">★★★★★</div>' +
          '<p>"Clean ingredients, no dyes, and my kids don\'t fight me on it. Exactly what I wanted."</p>' +
          '<cite>— Jessica R., verified buyer</cite>' +
        '</blockquote>' +
        '<blockquote class="fdq-review">' +
          '<div class="fdq-review__stars">★★★★★</div>' +
          '<p>"Switched from a big-box brand. The difference in energy and focus was obvious within two weeks."</p>' +
          '<cite>— Megan T., verified buyer</cite>' +
        '</blockquote>' +
        '</div></div>';

      html +=
        '<div class="fdq-return-offer">' +
        (offer.message ||
          'Returning offer unlocked: <strong>20% off first order</strong> with code <code>WELCOME20</code>.') +
        "</div>";
    }

    html += '<p class="fdq-result__retake">Not quite right? <button type="button" class="fdq-link" data-action="restart">Retake quiz</button></p></div>';
    this.contentEl.innerHTML = html;

    var fastPathBtn = this.contentEl.querySelector(".fdq-fast-path");
    if (fastPathBtn) {
      fastPathBtn.addEventListener("click", function () {
        var dest = isSubscriber ? "/checkout" : "/cart";
        addBundleToCart(fastPathBtn.dataset.archetype, self.dl, dest);
      });
    }
  };

  QuizApp.prototype.render = function (pushUrl) {
    var heroCopy = this.root.querySelector("[data-hero-copy]");
    if (heroCopy) heroCopy.hidden = this.state.view !== "landing";

    this.renderProgress();
    this.renderNav();
    if (this.state.view === "landing") this.renderLanding();
    if (this.state.view === "question") this.renderQuestion();
    if (this.state.view === "email_gate") this.renderEmailGate();
    if (this.state.view === "result") this.renderResult(false);
    if (this.state.view === "return_offer") this.renderResult(true);

    if (!this._urlReady) {
      this._urlReady = true;
      this.syncUrl(true);
    } else if (pushUrl) {
      this.syncUrl(false);
    } else {
      this.syncUrl(true);
    }
  };

  document.addEventListener("DOMContentLoaded", function () {
    var roots = document.querySelectorAll("[data-firstday-quiz]");
    for (var i = 0; i < roots.length; i += 1) {
      new QuizApp(roots[i]).init();
    }
  });
})(window);
