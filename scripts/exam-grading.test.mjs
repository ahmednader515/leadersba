import test from "node:test";
import assert from "node:assert/strict";
import { gradeExam, publicQuestions } from "../lib/quiz-grading.ts";

const questions = [
  { id: "mcq", type: "MULTIPLE_CHOICE", questionText: "2 + 2", options: [
    { id: "four", text: "4", isCorrect: true }, { id: "five", text: "5", isCorrect: false },
  ] },
  { id: "tf", type: "TRUE_FALSE", questionText: "The sky is blue", options: [
    { id: "true", text: "True", isCorrect: true }, { id: "false", text: "False", isCorrect: false },
  ] },
  { id: "essay", type: "ESSAY", questionText: "Explain", options: [] },
];

test("grades choice and true/false answers on the server, excluding essays", () => {
  assert.deepEqual(gradeExam(questions, { mcq: "four", tf: "true", essay: "Explanation" }), { score: 2, totalQuestions: 2 });
  assert.deepEqual(gradeExam(questions, { mcq: "five", tf: "true" }), { score: 1, totalQuestions: 2 });
});
test("missing, foreign and invented answers earn no marks", () => {
  assert.deepEqual(gradeExam(questions, {}), { score: 0, totalQuestions: 2 });
  assert.deepEqual(gradeExam(questions, { mcq: "true", tf: "invented", score: "100" }), { score: 0, totalQuestions: 2 });
});
test("the exam payload never exposes the answer key and preserves the server snapshot", () => {
  const payload = publicQuestions(questions);
  for (const question of payload) for (const option of question.options) assert.equal("isCorrect" in option, false);
  assert.equal(questions[0].options[0].isCorrect, true);
});
test("essay-only exams do not receive an invented percentage", () => {
  assert.deepEqual(gradeExam([questions[2]], { essay: "Answer" }), { score: 0, totalQuestions: 0 });
});
