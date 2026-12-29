import { type Grade, GRADES } from "@/lib/grades";

/** What one visitor did in one experiment. It stays in their browser. */
export interface Judgement {
  grades: Record<string, Grade>;
  /** The run codes in the order of the letters. */
  order: string[];
}

const keyOf = (experiment: string): string => `same-task:${experiment}`;

function shuffled(codes: string[]): string[] {
  const result = [...codes];
  for (let last = result.length - 1; last > 0; last--) {
    const pick = Math.floor(Math.random() * (last + 1));
    [result[last], result[pick]] = [result[pick], result[last]];
  }
  return result;
}

/** The saved judgement, or a new one with the runs in random order. */
export function loadJudgement(experiment: string, codes: string[]): Judgement {
  let saved: Partial<Judgement> = {};
  try {
    saved = JSON.parse(localStorage.getItem(keyOf(experiment)) ?? "{}") ?? {};
  } catch {
    // Storage is blocked or damaged, so this visit starts from nothing.
  }

  const order = Array.isArray(saved.order) ? saved.order : [];
  const known = [...new Set(order)].filter((code) => codes.includes(code));
  const added = codes.filter((code) => !known.includes(code));
  const grades = Object.entries(saved.grades ?? {}).filter(
    ([code, grade]) => codes.includes(code) && GRADES.includes(grade),
  );

  return {
    grades: Object.fromEntries(grades),
    order: [...known, ...shuffled(added)],
  };
}

export function saveJudgement(experiment: string, judgement: Judgement): void {
  try {
    localStorage.setItem(keyOf(experiment), JSON.stringify(judgement));
  } catch {
    // Without storage, the grades last until the page closes.
  }
}

/** The name of a result for screen readers, such as "deck A, graded good". */
export function describeResult(
  output: string,
  letter: string,
  grade?: Grade,
): string {
  return `${output} ${letter}, ${grade ? `graded ${grade}` : "not graded"}`;
}

export function showMark(mark: SVGElement, grade?: Grade, isNew = false): void {
  mark.toggleAttribute("hidden", !grade);
  mark.classList.toggle("is-new", isNew);
  if (!grade) return;

  mark.dataset.mark = grade;
  mark.querySelector("use")!.setAttribute("href", `#mark-${grade}`);
}
