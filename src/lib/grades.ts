export const GRADES = ["strong", "good", "weak"] as const;
export type Grade = (typeof GRADES)[number];

export const GRADE_LABELS: Record<Grade, string> = {
  good: "Good",
  strong: "Strong",
  weak: "Weak",
};

/** What a visitor says about a result with each grade. */
export const GRADE_MEANINGS: Record<Grade, string> = {
  good: "Needs small fixes",
  strong: "Ready to use",
  weak: "Needs redoing",
};
