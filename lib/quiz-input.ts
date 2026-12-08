import { z } from "zod";

const optionSchema = z.object({ text: z.string().trim().min(1).max(5000), isCorrect: z.boolean() });
export const quizInputSchema = z.object({
  title: z.string().trim().min(1).max(300),
  courseId: z.string().min(1),
  timeLimitMinutes: z.number().int().min(1).max(1440).nullable(),
  expiresAt: z.string().datetime({ offset: true }).nullable(),
  isActive: z.boolean(),
  questions: z.array(z.object({
    type: z.enum(["MULTIPLE_CHOICE", "TRUE_FALSE", "ESSAY"]),
    questionText: z.string().trim().min(1).max(10000),
    options: z.array(optionSchema).max(20),
  }).refine(q => q.type === "ESSAY" || (
    q.options.length >= 2 && q.options.filter(o => o.isCorrect).length === 1 &&
    (q.type !== "TRUE_FALSE" || (q.options.length === 2 && q.options.filter(o => o.isCorrect).length === 1))
  ), "Add at least two options and select a correct answer." )).min(1).max(200),
}).refine(q => !q.isActive || !q.expiresAt || new Date(q.expiresAt).getTime() > Date.now(),
  "Choose a future closing time before activating the quiz.");

export type QuizInput = z.infer<typeof quizInputSchema>;
