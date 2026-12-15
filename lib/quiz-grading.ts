export type ExamQuestion = {
  id: string; type: string; questionText: string;
  options: { id: string; text: string; isCorrect: boolean }[];
};

export function gradeExam(questions: ExamQuestion[], answers: Record<string, string>) {
  const scored = questions.filter(q => q.type !== "ESSAY");
  return { score: scored.filter(q => q.options.some(o => o.id === answers[q.id] && o.isCorrect)).length,
    totalQuestions: scored.length };
}

export function publicQuestions(questions: ExamQuestion[]) {
  return questions.map(q => ({ ...q, options: q.options.map(({ id, text }) => ({ id, text })) }));
}
