/**
 * Pure quiz logic — no DOM, no network.
 * Unit-testable; consumed by quiz-app.js.
 */
(function (global) {
  var ARCHETYPES = [
    "picky_eater_parent",
    "whole_family_buyer",
    "teen_support",
    "toddler_support",
    "self_care_women"
  ];

  function emptyScoreMap() {
    var map = {};
    for (var i = 0; i < ARCHETYPES.length; i += 1) {
      map[ARCHETYPES[i]] = 0;
    }
    return map;
  }

  function normalizeQuizData(raw) {
    var data = raw || {};
    if (!data.meta) data.meta = { quizId: "firstday-family-quiz" };
    if (!data.results) data.results = {};
    if (!data.archetypes) data.archetypes = {};
    if (!data.products) data.products = {};
    if (!data.shortVariantQuestions) data.shortVariantQuestions = [];
    if (!data.questions) data.questions = [];
    if (!data.emailGate) data.emailGate = {};
    return data;
  }

  function getChoiceScores(choice) {
    if (!choice) return {};
    if (choice.scores && typeof choice.scores === "object") return choice.scores;
    return {};
  }

  function applyScores(scoreMap, choice) {
    var scores = getChoiceScores(choice);
    var keys = Object.keys(scores);
    for (var i = 0; i < keys.length; i += 1) {
      var k = keys[i];
      scoreMap[k] = (scoreMap[k] || 0) + scores[k];
    }
    return scoreMap;
  }

  function getTopArchetype(scoreMap) {
    var entries = Object.keys(scoreMap || {}).map(function (key) {
      return [key, scoreMap[key]];
    });
    entries.sort(function (a, b) {
      return b[1] - a[1];
    });
    return entries.length ? entries[0][0] : "picky_eater_parent";
  }

  function getQuestionById(questions, id) {
    for (var i = 0; i < questions.length; i += 1) {
      if (questions[i].id === id) return questions[i];
    }
    return null;
  }

  function getVisibleQuestions(questions, shortVariantQuestions, mode) {
    if (mode !== "short") return questions;
    return questions.filter(function (q) {
      return shortVariantQuestions.indexOf(q.id) > -1;
    });
  }

  function resolveProducts(result, catalog) {
    if (!result || !result.products) return [];
    return result.products
      .map(function (item) {
        if (!item) return null;
        if (typeof item === "object" && item.handle) return item;
        if (typeof item === "string" && catalog && catalog[item]) return catalog[item];
        return null;
      })
      .filter(Boolean);
  }

  function mergeUiOverrides(data, ui) {
    if (!ui) return data;
    data.ui = ui;
    if (ui.emailGate) {
      data.emailGate = Object.assign({}, data.emailGate || {}, ui.emailGate);
    }
    return data;
  }

  function computeScoresFromAnswers(questions, answers) {
    var scoreMap = emptyScoreMap();
    if (!answers) return scoreMap;

    var questionIds = Object.keys(answers);
    for (var i = 0; i < questionIds.length; i += 1) {
      var qid = questionIds[i];
      var question = getQuestionById(questions, qid);
      if (!question) continue;

      var selectedIds = answers[qid];
      for (var j = 0; j < question.choices.length; j += 1) {
        var choice = question.choices[j];
        if (selectedIds.indexOf(choice.id) > -1) {
          applyScores(scoreMap, choice);
        }
      }
    }
    return scoreMap;
  }

  global.FDQ = global.FDQ || {};
  global.FDQ.Engine = {
    ARCHETYPES: ARCHETYPES,
    emptyScoreMap: emptyScoreMap,
    normalizeQuizData: normalizeQuizData,
    getChoiceScores: getChoiceScores,
    applyScores: applyScores,
    getTopArchetype: getTopArchetype,
    getQuestionById: getQuestionById,
    getVisibleQuestions: getVisibleQuestions,
    resolveProducts: resolveProducts,
    mergeUiOverrides: mergeUiOverrides,
    computeScoresFromAnswers: computeScoresFromAnswers
  };
})(typeof window !== "undefined" ? window : global);
