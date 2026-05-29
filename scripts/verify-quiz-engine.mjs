/**
 * Run: node scripts/verify-quiz-engine.mjs
 * Loads engine in Node via vm (no DOM).
 */
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import vm from "vm";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");

const engineSrc = readFileSync(join(root, "assets/quiz-engine.js"), "utf8");
const data = JSON.parse(readFileSync(join(root, "assets/quiz-data.json"), "utf8"));

const sandbox = { window: {}, console };
vm.runInNewContext(engineSrc, sandbox);
const Engine = sandbox.window.FDQ.Engine;

const normalized = Engine.normalizeQuizData(data);
const score = Engine.emptyScoreMap();
const q1 = Engine.getQuestionById(normalized.questions, "q1");
const firstChoice = q1.choices[0];

Engine.applyScores(score, firstChoice);
const top = Engine.getTopArchetype(score);

if (!q1) throw new Error("q1 missing");
if (!firstChoice.scores) throw new Error("choice should have scores in JSON");
if (top !== "picky_eater_parent") {
  throw new Error("expected picky_eater_parent, got " + top);
}

const visible = Engine.getVisibleQuestions(
  normalized.questions,
  normalized.shortVariantQuestions,
  "short"
);
if (visible.length !== 3) {
  throw new Error("short quiz should have 3 questions, got " + visible.length);
}

const recomputed = Engine.computeScoresFromAnswers(normalized.questions, {
  q1: [firstChoice.id]
});
if (!recomputed.picky_eater_parent || recomputed.picky_eater_parent !== score.picky_eater_parent) {
  throw new Error("computeScoresFromAnswers mismatch");
}

console.log("verify-quiz-engine: OK");
