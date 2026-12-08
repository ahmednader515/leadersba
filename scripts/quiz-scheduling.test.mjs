import test from "node:test";
import assert from "node:assert/strict";
import { isQuizAvailable } from "../lib/quiz-availability.ts";
import { quizInputSchema } from "../lib/quiz-input.ts";

const now = Date.parse("2026-12-08T12:00:00Z");
test("quiz closes exactly at the deadline, including equivalent timezone offsets", () => {
  const quiz = { isActive: true, expiresAt: "2026-12-08T14:00:00+02:00" };
  assert.equal(isQuizAvailable(quiz, now - 1), true);
  assert.equal(isQuizAvailable(quiz, now), false);
  assert.equal(isQuizAvailable(quiz, now + 1), false);
});
test("manual disable applies with or without a future deadline", () => {
  assert.equal(isQuizAvailable({ is_active: false }, now), false);
  assert.equal(isQuizAvailable({ is_active: false, expires_at: "2026-12-09T12:00:00Z" }, now), false);
});
test("existing quizzes and active quizzes without deadlines remain available", () => {
  assert.equal(isQuizAvailable({}, now), true);
  assert.equal(isQuizAvailable({ isActive: true, expiresAt: null }, now), true);
});
const input = () => ({ title: "Review", courseId: "course", isActive: true,
  expiresAt: new Date(Date.now() + 3600000).toISOString(), timeLimitMinutes: 30,
  questions: [{ type: "MULTIPLE_CHOICE", questionText: "2 + 2?", options: [
    { text: "4", isCorrect: true }, { text: "5", isCorrect: false },
  ] }],
});
test("quiz validation accepts future closing times and unlimited attempts duration", () => {
  assert.equal(quizInputSchema.safeParse(input()).success, true);
  assert.equal(quizInputSchema.safeParse({ ...input(), expiresAt: null, timeLimitMinutes: null }).success, true);
});
test("expired quizzes can be saved disabled but cannot be reactivated", () => {
  const expired = { ...input(), expiresAt: new Date(Date.now() - 1000).toISOString() };
  assert.equal(quizInputSchema.safeParse(expired).success, false);
  assert.equal(quizInputSchema.safeParse({ ...expired, isActive: false }).success, true);
});
test("rejects invalid dates, incomplete questions, missing correct answers and invalid durations", () => {
  for (const patch of [{ expiresAt: "bad" }, { title: " " }, { courseId: "" }, { questions: [] },
    { timeLimitMinutes: 0 }, { timeLimitMinutes: 1.5 }, { timeLimitMinutes: 1441 }]) {
    assert.equal(quizInputSchema.safeParse({ ...input(), ...patch }).success, false);
  }
  const quiz = input();
  quiz.questions[0].options[0].isCorrect = false;
  assert.equal(quizInputSchema.safeParse(quiz).success, false);
});
test("true/false requires exactly two options and one correct answer; essays need no options", () => {
  const quiz = input();
  quiz.questions[0].type = "TRUE_FALSE";
  assert.equal(quizInputSchema.safeParse(quiz).success, true);
  quiz.questions[0].options[1].isCorrect = true;
  assert.equal(quizInputSchema.safeParse(quiz).success, false);
  quiz.questions[0].type = "ESSAY";
  quiz.questions[0].options = [];
  assert.equal(quizInputSchema.safeParse(quiz).success, true);
});
