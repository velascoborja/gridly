import { z } from "zod";

export const yearSchema = z.number().int().min(1900).max(2200).describe("Calendar year, e.g. 2026");
export const monthSchema = z.number().int().min(1).max(12).describe("Month number, 1 = January … 12 = December");

export function json(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

export function toolError(message: string) {
  return { isError: true, content: [{ type: "text" as const, text: message }] };
}
