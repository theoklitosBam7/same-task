import { type Grade, GRADE_LABELS, GRADES } from "@/lib/grades";
import { duration, money } from "@/lib/format";
import { letterFor } from "@/lib/letters";
import { loadJudgement, showMark } from "@/scripts/grades";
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
  const rows = [...root.querySelectorAll<HTMLTableRowElement>("tbody tr")];
  const codes = rows.map((row) => row.dataset.code!);
  const { grades, order } = loadJudgement(root.dataset.resultsFor!, codes);
  const hasGrades = Object.keys(grades).length > 0;

  if (hasGrades) {
    root.querySelector<HTMLElement>("[data-ungraded]")!.hidden = true;
    root.querySelector<HTMLElement>("[data-graded]")!.hidden = false;
    root.querySelector("[data-verdict]")!.textContent = verdict(rows, grades);
    showOwnGrades(root, grades);
    showLetters(root, grades, order);
    showGradeColumn(root, rows, grades);
    startPlot(root, rows, grades);
  }
  startTable(root, rows, grades);
  openLinkedRun(root);
  startLiveLinks(root);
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

/** Puts the visitor's grade beside each grade from a reviewer. */
function showOwnGrades(root: HTMLElement, grades: Record<string, Grade>): void {
  for (const note of root.querySelectorAll<HTMLElement>("[data-own-grade]")) {
    const grade = grades[note.dataset.ownGrade!];
    if (grade) note.textContent = `You: ${GRADE_LABELS[grade]}.`;
  }
}

function startLiveLinks(root: HTMLElement): void {
  const live = createLiveViewer(root);
  for (const link of root.querySelectorAll<HTMLAnchorElement>(
    "[data-live-name]",
  )) {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      live.open(link.href, link.dataset.liveName!);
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
  const body = root.querySelector("tbody")!;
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
function openLinkedRun(root: HTMLElement): void {
  const open = (): void => {
    const target = document.getElementById(location.hash.slice(1));
    if (target instanceof HTMLDetailsElement && root.contains(target)) {
      target.open = true;
    }
  };
  addEventListener("hashchange", open);
  open();
}
