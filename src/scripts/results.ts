import { type Grade, GRADE_LABELS, GRADES } from "@/lib/grades";
import { duration, money } from "@/lib/format";
import { letterFor } from "@/lib/letters";
import { loadJudgement, saveJudgement, showMark } from "@/scripts/grades";
import { createLiveViewer } from "@/scripts/live";

type Axis = "cost" | "time";

const LANE_HEIGHT = 30;
const DOT_WIDTH = 12;
const TICK_DISTANCE = 56;
const TICKS: Record<Axis, number[]> = {
  cost: [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100],
  time: [30, 60, 120, 300, 600, 1200, 1800, 3600, 7200, 18_000],
};
const AXIS_NOTES: Record<Axis, string> = {
  cost: "Further left is cheaper. The scale is logarithmic: $0.10 to $0.20 is as wide as $0.50 to $1.",
  time: "Further left is faster. The scale is logarithmic: 2 to 4 minutes is as wide as 10 to 20 minutes.",
};
const TICK_LABELS: Record<Axis, (value: number) => string> = {
  cost: (value) => `$${value < 1 ? value.toFixed(2) : value}`,
  time: (value) => (value < 60 ? `${value} s` : `${value / 60} min`),
};

export function showResults(root: HTMLElement): void {
  const rows = [...root.querySelectorAll<HTMLTableRowElement>("tr[data-code]")];
  const codes = rows.map((row) => row.dataset.code!);
  const experiment = root.dataset.resultsFor!;
  const judgement = loadJudgement(experiment, codes);
  const { grades, order } = judgement;
  const hasGrades = Object.keys(grades).length > 0;
  // The grading page must show the letters that are on the cards here.
  saveJudgement(experiment, judgement);
  showLetters(root, grades, order);

  if (hasGrades) {
    root.querySelector<HTMLElement>("[data-ungraded]")!.hidden = true;
    root.querySelector("[data-verdict]")!.textContent = verdict(rows, grades);
    showOwnGrades(root, grades);
    showAgreement(root, grades);
    showGradeColumn(root, rows, grades);
    startPlot(root, rows, grades);
  }
  startTable(root, rows, grades);
  const uncoverAll = startCovers(root, experiment, grades);
  openLinkedRun(root, uncoverAll);
  startLiveLinks(root);
  root.dataset.ready = "";
}

const uncoveredKey = (experiment: string): string =>
  `same-task-uncovered:${experiment}`;
const guessesKey = (experiment: string): string =>
  `same-task-guesses:${experiment}`;

/** The guess of a visitor who does not want to name a model. */
const NO_GUESS = "unknown";

function load(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    // Storage is blocked or damaged, so this visit starts from nothing.
    return null;
  }
}

/** The codes of the runs whose names this visitor has seen. */
function loadUncovered(experiment: string): Set<string> {
  const saved = load(uncoveredKey(experiment));
  return new Set(Array.isArray(saved) ? saved : []);
}

/** The code of the run that the visitor named, for each run. */
function loadGuesses(
  experiment: string,
  codes: string[],
): Record<string, string> {
  // A saved guess can name a run that is no longer published.
  const guesses = Object.entries(load(guessesKey(experiment)) ?? {}).filter(
    ([, guess]) => guess === NO_GUESS || codes.includes(guess),
  );
  return Object.fromEntries(guesses);
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Without storage, this lasts until the page closes.
  }
}

/** Keeps each name under a strip until the visitor guesses it and takes the strip off. Returns a function that takes off every strip. */
function startCovers(
  root: HTMLElement,
  experiment: string,
  grades: Record<string, Grade>,
): () => void {
  const find = <T extends HTMLElement>(selector: string): T =>
    root.querySelector<T>(selector)!;
  const output = root.dataset.output!;
  const cards = new Map(
    [...root.querySelectorAll<HTMLElement>("[data-reveal] > [data-code]")].map(
      (card) => [card.dataset.code!, card],
    ),
  );
  const codes = [...cards.keys()];
  const seen = loadUncovered(experiment);
  const guesses = loadGuesses(experiment, codes);
  const graded = Object.keys(grades).length;
  find("[data-graded-count]").textContent =
    `You graded ${graded} of ${codes.length}.`;

  function showState(): void {
    for (const [code, card] of cards) {
      showCard(card, output, !seen.has(code), guesses[code]);
      // A name that is already on the page is no longer a possible guess.
      for (const option of card.querySelector<HTMLSelectElement>(
        "[data-guess]",
      )!.options) {
        option.disabled = option.value === "" || seen.has(option.value);
      }
    }

    const isCovered = codes.some((code) => !seen.has(code));
    root.toggleAttribute("data-covered", isCovered);
    find("[data-ungraded] [data-uncover-all]").hidden = !isCovered;
    find("[data-ready-to-uncover]").hidden = !isCovered || graded === 0;
    find("[data-graded]").hidden = isCovered || graded === 0;

    // Without an open guess, there is nothing to skip.
    const isReady = codes.every((code) => seen.has(code) || guesses[code]);
    for (const button of root.querySelectorAll("[data-uncover-all]")) {
      button.textContent = isReady
        ? "Show all names"
        : "Skip guessing and show all names";
    }
    find("[data-ready-to-uncover] [data-uncover-all]").classList.toggle(
      "action-main",
      isReady,
    );

    const guessed = codes.filter((code) => cards.has(guesses[code]));
    const right = guessed.filter((code) => guesses[code] === code);
    find("[data-score]").hidden = isCovered || guessed.length === 0;
    find("[data-score]").textContent =
      `Models you guessed right: ${right.length} of ${guessed.length}.`;
  }

  function uncover(chosen: string[]): void {
    root.dataset.uncovering = "";
    chosen.forEach((code, turn) => {
      cards.get(code)!.style.setProperty("--turn", String(turn));
      seen.add(code);
    });
    save(uncoveredKey(experiment), [...seen]);
    showState();
    // The button that had the focus is gone.
    cards
      .get(chosen[0])!
      .querySelector("strong")!
      .focus({ preventScroll: true });
  }

  for (const [code, card] of cards) {
    const guess = card.querySelector<HTMLSelectElement>("[data-guess]")!;
    guess.addEventListener("change", () => {
      guesses[code] = guess.value;
      save(guessesKey(experiment), guesses);
      showState();
    });
    card
      .querySelector("[data-uncover]")!
      .addEventListener("click", () => uncover([code]));
  }
  for (const button of root.querySelectorAll("[data-uncover-all]")) {
    button.addEventListener("click", () =>
      uncover(codes.filter((code) => !seen.has(code))),
    );
  }
  showState();

  return () => {
    for (const code of codes) seen.add(code);
    showState();
  };
}

function showCard(
  card: HTMLElement,
  output: string,
  isCovered: boolean,
  guess = "",
): void {
  const letter = card.querySelector("[data-letter]")!.textContent;
  const { liveName } =
    card.querySelector<HTMLElement>("[data-live-name]")!.dataset;
  const list = card.querySelector<HTMLSelectElement>("[data-guess]")!;
  const button = card.querySelector<HTMLButtonElement>("[data-uncover]")!;
  card.toggleAttribute("data-covered", isCovered);
  card.querySelector("img")!.alt = isCovered
    ? `Open ${output} ${letter}`
    : `Open the ${output} by ${liveName}`;
  list.value = guess;
  list.setAttribute("aria-label", `Your guess for ${output} ${letter}`);
  button.disabled = list.value === "";
  button.setAttribute("aria-label", `Show name of ${output} ${letter}`);

  const hasGuess = list.value !== "" && list.value !== NO_GUESS;
  const isRight = list.value === card.dataset.code;
  card.querySelector("[data-outcome]")!.textContent =
    isCovered || !hasGuess
      ? ""
      : isRight
        ? "You guessed right"
        : `You guessed ${list.selectedOptions[0].text}`;
}

/** One or two sentences about the results with the visitor's best grade. */
function verdict(
  rows: HTMLTableRowElement[],
  grades: Record<string, Grade>,
): string {
  const bestGrade = GRADES.find((grade) =>
    rows.some((row) => grades[row.dataset.code!] === grade),
  )!;
  const label = GRADE_LABELS[bestGrade];
  const best = rows.filter((row) => grades[row.dataset.code!] === bestGrade);
  const lowest = (axis: Axis): HTMLElement =>
    best.toSorted(
      (a, b) => Number(a.dataset[axis]) - Number(b.dataset[axis]),
    )[0];
  const cheapest = lowest("cost");
  const fastest = lowest("time");
  const cost = money(Number(cheapest.dataset.cost));
  const time = `${duration(Number(fastest.dataset.time))} min`;

  if (best.length === 1) {
    return `You gave your best grade, ${label}, to one model: ${cheapest.dataset.name} (${time}, ${cost}).`;
  }
  const start = `You gave your best grade, ${label}, to ${best.length} models.`;
  return cheapest === fastest
    ? `${start} ${cheapest.dataset.name} was the cheapest of them (${cost}) and the fastest (${time}).`
    : `${start} ${cheapest.dataset.name} was the cheapest of them (${cost}), and ${fastest.dataset.name} was the fastest (${time}).`;
}

/** Puts the visitor's grade beside the grades from the reviewers. */
function showOwnGrades(root: HTMLElement, grades: Record<string, Grade>): void {
  for (const cell of root.querySelectorAll<HTMLElement>("[data-own-grade]")) {
    const grade = grades[cell.dataset.ownGrade!];
    if (!grade) {
      cell.textContent = "Not graded";
      continue;
    }
    const opinion = document.createElement("span");
    const mark = root
      .querySelector(".tag .mark")!
      .cloneNode(true) as SVGElement;
    opinion.className = "opinion";
    showMark(mark, grade);
    opinion.append(mark, GRADE_LABELS[grade]);
    cell.replaceChildren(opinion);
  }
}

/** Says how often each reviewer gave the same grade as the visitor. */
function showAgreement(root: HTMLElement, grades: Record<string, Grade>): void {
  const text = root.querySelector<HTMLElement>("[data-agreement]");
  if (!text) return;

  const counts = new Map<string, { same: number; shared: number }>();
  for (const row of root.querySelectorAll<HTMLElement>("[data-opinions]")) {
    const own = grades[row.dataset.opinions!];
    if (!own) continue;
    for (const cell of row.querySelectorAll<HTMLElement>(
      "[data-reviewer][data-grade]",
    )) {
      const name = cell.dataset.reviewer!;
      const count = counts.get(name) ?? { same: 0, shared: 0 };
      count.shared += 1;
      if (cell.dataset.grade === own) count.same += 1;
      counts.set(name, count);
    }
  }
  text.textContent = [...counts]
    .map(
      ([name, { same, shared }]) =>
        `${name} gave the same grade as you to ${same} of ${shared}.`,
    )
    .join(" ");
  text.hidden = counts.size === 0;
}

function startLiveLinks(root: HTMLElement): void {
  const live = createLiveViewer(root);
  for (const link of root.querySelectorAll<HTMLAnchorElement>(
    "[data-live-name]",
  )) {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      const card = link.closest<HTMLElement>("[data-code]")!;
      if ("covered" in card.dataset) {
        const letter = card.querySelector("[data-letter]")!.textContent;
        live.open(link.href, letter, true);
      } else {
        live.open(link.href, link.dataset.liveName!);
      }
    });
  }
}

function showLetters(
  root: HTMLElement,
  grades: Record<string, Grade>,
  order: string[],
): void {
  const list = root.querySelector("[data-reveal]")!;

  // The same order as on the grading page.
  order.forEach((code, index) => {
    const item = list.querySelector(`[data-code="${code}"]`)!;
    list.append(item);
    item.querySelector("[data-letter]")!.textContent = letterFor(index);
    item.querySelector<HTMLElement>(".tag")!.hidden = false;
    showMark(item.querySelector<SVGElement>(".mark")!, grades[code]);
  });
}

function showGradeColumn(
  root: HTMLElement,
  rows: HTMLTableRowElement[],
  grades: Record<string, Grade>,
): void {
  for (const cell of root.querySelectorAll<HTMLElement>(
    "[data-grade-column]",
  )) {
    cell.hidden = false;
  }
  for (const row of rows) {
    const grade = grades[row.dataset.code!];
    row.querySelector("[data-grade-cell]")!.textContent = grade
      ? GRADE_LABELS[grade]
      : "Not graded";
  }
}

function startPlot(
  root: HTMLElement,
  rows: HTMLTableRowElement[],
  grades: Record<string, Grade>,
): void {
  const section = root.querySelector<HTMLElement>("[data-plot]")!;
  const bands = section.querySelector<HTMLElement>("[data-bands]")!;
  const buttons = [
    ...section.querySelectorAll<HTMLButtonElement>("[data-axis]"),
  ];
  let axis: Axis = "cost";
  section.hidden = false;

  const draw = (): void => {
    section.querySelector("[data-axis-name]")!.textContent = axis;
    section.querySelector("[data-axis-note]")!.textContent = AXIS_NOTES[axis];
    drawBands(bands, rows, grades, axis);
  };
  for (const button of buttons) {
    button.addEventListener("click", () => {
      axis = button.dataset.axis as Axis;
      for (const other of buttons) {
        other.setAttribute("aria-pressed", String(other === button));
      }
      draw();
    });
  }
  // Also draws the first time.
  new ResizeObserver(draw).observe(section);
  void document.fonts.ready.then(draw);
}

/** One band for each grade. A point moves down a lane when its label would touch another. */
function drawBands(
  container: HTMLElement,
  rows: HTMLTableRowElement[],
  grades: Record<string, Grade>,
  axis: Axis,
): void {
  const valueOf = (row: HTMLElement): number => Number(row.dataset[axis]);
  const lowest = Math.log(Math.min(...rows.map(valueOf)));
  const highest = Math.log(Math.max(...rows.map(valueOf)));
  const shareOf = (value: number): number =>
    (Math.log(value) - lowest) / (highest - lowest || 1);
  container.replaceChildren();

  for (const grade of GRADES) {
    const band = document.createElement("div");
    const name = document.createElement("div");
    const lane = document.createElement("div");
    band.className = "band";
    name.className = "band-name";
    name.textContent = GRADE_LABELS[grade];
    lane.className = "lane";
    band.append(name, lane);
    container.append(band);

    const width = lane.clientWidth;
    const ticks = ticksFor(axis, shareOf, width);
    for (const { left } of ticks) {
      const line = document.createElement("span");
      line.className = "line";
      line.style.left = `${left}px`;
      lane.append(line);
    }
    // The right end of the last label in each lane.
    const laneEnds: number[] = [];
    const graded = rows
      .filter((row) => grades[row.dataset.code!] === grade)
      .sort((a, b) => valueOf(a) - valueOf(b));

    for (const row of graded) {
      const dot = shareOf(valueOf(row)) * (width - DOT_WIDTH);
      const shownValue =
        row.querySelectorAll(".value")[axis === "time" ? 0 : 1];
      const point = document.createElement("span");
      point.className = "point";
      point.textContent = `${row.dataset.name}, ${shownValue.textContent}`;
      lane.append(point);

      const labelWidth = point.offsetWidth;
      const isFlipped = dot + labelWidth > width;
      const left = isFlipped ? Math.max(dot + DOT_WIDTH - labelWidth, 0) : dot;
      let level = laneEnds.findIndex((end) => end + 14 < left);
      if (level === -1) level = laneEnds.length;
      laneEnds[level] = left + labelWidth;

      point.classList.toggle("is-flipped", isFlipped);
      point.style.left = `${left}px`;
      point.style.top = `${level * LANE_HEIGHT}px`;
    }
    lane.style.height = `${Math.max(laneEnds.length, 1) * LANE_HEIGHT}px`;

    if (grade !== GRADES.at(-1)) continue;
    const scale = band.cloneNode() as HTMLElement;
    const scaleLane = lane.cloneNode() as HTMLElement;
    scaleLane.style.height = "1.4rem";
    for (const { label, left } of ticks) {
      const tick = document.createElement("span");
      tick.className = "tick";
      tick.textContent = label;
      tick.style.left = `${left}px`;
      scaleLane.append(tick);
    }
    scale.append(document.createElement("div"), scaleLane);
    container.append(scale);
  }
}

/** Round values inside the range, without labels that touch. */
function ticksFor(
  axis: Axis,
  shareOf: (value: number) => number,
  width: number,
): { label: string; left: number }[] {
  const ticks: { label: string; left: number }[] = [];
  for (const value of TICKS[axis]) {
    const share = shareOf(value);
    if (share < 0 || share > 1) continue;
    const left = share * (width - DOT_WIDTH) + DOT_WIDTH / 2;
    const previous = ticks.at(-1);
    if (previous && left - previous.left < TICK_DISTANCE) continue;
    ticks.push({ label: TICK_LABELS[axis](value), left });
  }
  return ticks;
}

function startTable(
  root: HTMLElement,
  rows: HTMLTableRowElement[],
  grades: Record<string, Grade>,
): void {
  const body = rows[0].parentElement!;
  const filters = [
    ...root.querySelectorAll<HTMLSelectElement>("[data-filter]"),
  ];

  const gradeRank = (row: HTMLElement): number => {
    const grade = grades[row.dataset.code!];
    return grade ? GRADES.indexOf(grade) : GRADES.length;
  };
  const compareBy = (key: string, a: HTMLElement, b: HTMLElement): number => {
    if (key === "name") return a.dataset.name!.localeCompare(b.dataset.name!);
    if (key === "grade") return gradeRank(a) - gradeRank(b);
    return Number(a.dataset[key]) - Number(b.dataset[key]);
  };

  for (const button of root.querySelectorAll<HTMLElement>("[data-sort]")) {
    button.addEventListener("click", () => {
      const header = button.closest("th")!;
      const direction =
        header.ariaSort === "ascending" ? "descending" : "ascending";
      for (const other of header.parentElement!.children) {
        other.ariaSort = "none";
      }
      header.ariaSort = direction;
      const sign = direction === "ascending" ? 1 : -1;
      body.append(
        ...rows.toSorted(
          (a, b) => sign * compareBy(button.dataset.sort!, a, b),
        ),
      );
    });
  }

  const applyFilters = (): void => {
    for (const row of rows) {
      row.hidden = filters.some(
        ({ dataset, value }) => value && row.dataset[dataset.filter!] !== value,
      );
    }
    root.querySelector<HTMLElement>("[data-no-rows]")!.hidden = rows.some(
      (row) => !row.hidden,
    );
  };
  for (const filter of filters) {
    filter.addEventListener("change", applyFilters);
  }
  root.querySelector("[data-reset-filters]")!.addEventListener("click", () => {
    for (const filter of filters) filter.value = "";
    applyFilters();
    filters[0].focus();
  });
}

/** Opens the run that a link such as #gpt-6-luna points to. */
function openLinkedRun(root: HTMLElement, uncoverAll: () => void): void {
  const open = (): void => {
    const target = document.getElementById(location.hash.slice(1));
    if (!(target instanceof HTMLDetailsElement && root.contains(target))) {
      return;
    }
    target.open = true;
    if (!root.hasAttribute("data-covered")) return;

    // The link already names its model. The browser could not scroll to a hidden run.
    uncoverAll();
    target.scrollIntoView();
  };
  addEventListener("hashchange", open);
  open();
}
