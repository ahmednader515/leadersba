import { z } from "zod";

export const deleteExamResultsSchema = z.union([
  z.object({ ids: z.array(z.string().min(1).max(200)).min(1).max(10000) }).strict(),
  z.object({ all: z.literal(true), student: z.string().max(300).default(""), quiz: z.string().max(300).default("") }).strict(),
]);

export type DeleteExamResultsInput = z.infer<typeof deleteExamResultsSchema>;
