import { type Grade, GRADES } from "@/lib/grades";
import { letterFor } from "@/lib/letters";
import {
  describeResult,
  loadJudgement,
  saveJudgement,
  showMark,
} from "@/scripts/grades";
import { createLiveViewer } from "@/scripts/live";

type Target = "live" | "main" | "second";

const SWIPE_DISTANCE = 40;

export function startJudging(root: HTMLElement): void {
  const find = <T extends HTMLElement>(
    selector: string,
    parent: HTMLElement = root,
  ): T => parent.querySelector<T>(selector)!;

  const experiment = root.dataset.judge!;
  const { files, noun, output } = root.dataset as Record<string, string>;
  const slideCount = Number(root.dataset.count);
  const workspace = find("[data-workspace]");
  const lineup = find("[data-lineup]");
  const items = new Map(
    [...lineup.querySelectorAll<HTMLElement>("[data-code]")].map((item) => [
      item.dataset.code!,
      item,
    ]),
  );
  const compare = find<HTMLSelectElement>("[data-compare]");
  const slideButtons = [
    ...root.querySelectorAll<HTMLButtonElement>("[data-slide]"),
  ];
  const panes = {
    main: find('[data-pane="main"]'),
    second: find('[data-pane="second"]'),
  };
  const live = createLiveViewer(root);

  const judgement = loadJudgement(experiment, [...items.keys()]);
  const linkedCode = location.hash.slice(1);
  /** The result that each group of grade buttons belongs to. */
  const shown: Record<Target, string> = {
    live: "",
    main: items.has(linkedCode) ? linkedCode : firstUngraded(),
    second: "",
  };
  let slide = 1;

  function firstUngraded(): string {
    return (
      judgement.order.find((code) => !judgement.grades[code]) ??
      judgement.order[0]
    );
  }

  const letterOf = (code: string): string =>
    letterFor(judgement.order.indexOf(code));
  const slideAddress = (code: string, number: number): string =>
    `${files}${code}/previews/${number}.webp`;

  function showTile(code: string, isNew = false): void {
    const item = items.get(code)!;
    const grade = judgement.grades[code];
    const tile = find("[data-tile]", item);
    showMark(item.querySelector<SVGElement>(".mark")!, grade, isNew);
    tile.setAttribute(
      "aria-label",
      describeResult(output, letterOf(code), grade),
    );
    if (code === shown.main) tile.setAttribute("aria-current", "true");
    else tile.removeAttribute("aria-current");
  }

  function showGrades(): void {
    for (const group of root.querySelectorAll<HTMLElement>("[data-grades]")) {
      const grade = judgement.grades[shown[group.dataset.grades as Target]];
      for (const button of group.querySelectorAll<HTMLElement>(
        "[data-grade]",
      )) {
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.grade === grade),
        );
      }
    }

    const graded = Object.keys(judgement.grades).length;
    const isDone = graded === items.size;
    const results = find("[data-results]");
    find("[data-progress]").textContent = isDone
      ? `All ${items.size} graded`
      : `${graded} of ${items.size} graded`;
    find("[data-clear]").hidden = graded === 0;
    results.textContent = graded > 0 ? "See results" : "Skip to the results";
    // When all have a grade, the button beside the grades leads to the results.
    results.hidden = isDone;

    const next = find("[data-next]");
    next.textContent = isDone ? "See results" : `Next ${output}`;
    next.classList.toggle(
      "action-main",
      isDone || shown.main in judgement.grades,
    );
  }

  function showPane(name: "main" | "second"): void {
    const code = shown[name];
    const pane = panes[name];
    pane.hidden = !code;
    if (!code) return;

    const image = find<HTMLImageElement>("[data-preview]", pane);
    image.src = slideAddress(code, slide);
    image.alt = `${noun} ${slide} of ${output} ${letterOf(code)}. Open it live.`;
    find("[data-pane-letter]", pane).textContent = letterOf(code);
  }

  function showStage(): void {
    showPane("main");
    showPane("second");
    workspace.toggleAttribute("data-compared", shown.second !== "");
    for (const code of items.keys()) showTile(code);

    for (const option of compare.options) {
      option.disabled = option.value === shown.main;
    }
    compare.value = shown.second;

    for (const button of slideButtons) {
      const number = Number(button.dataset.slide);
      button.querySelector("img")!.src = slideAddress(shown.main, number);
      if (number === slide) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    }
    showGrades();
  }

  function goToSlide(number: number): void {
    if (number < 1 || number > slideCount) return;
    slide = number;
    showStage();
  }

  function select(code: string): void {
    shown.main = code;
    slide = 1;
    if (shown.second === code) shown.second = "";
    history.replaceState(null, "", `#${code}`);
    showStage();
  }

  /** The next result without a grade, or simply the next one when all have a grade. */
  function selectNext(): void {
    const { grades, order } = judgement;
    const start = order.indexOf(shown.main) + 1;
    const following = [...order.slice(start), ...order.slice(0, start)];
    select(following.find((code) => !grades[code]) ?? following[0]);
  }

  /** Choosing the same grade again removes it. */
  function toggleGrade(code: string, grade: Grade): void {
    if (judgement.grades[code] === grade) delete judgement.grades[code];
    else judgement.grades[code] = grade;

    saveJudgement(experiment, judgement);
    showTile(code, true);
    showGrades();
  }

  function clearGrades(): void {
    if (!confirm("Clear all your grades for this experiment?")) return;
    judgement.grades = {};
    saveJudgement(experiment, judgement);
    showStage();
  }

  for (const code of judgement.order) {
    const item = items.get(code)!;
    lineup.append(item);
    find("[data-letter]", item).textContent = letterOf(code);
    compare.add(new Option(letterOf(code), code));
    find("[data-tile]", item).addEventListener("click", (event) => {
      event.preventDefault();
      select(code);
    });
  }
  lineup.dataset.ready = "";
  saveJudgement(experiment, judgement);

  for (const group of root.querySelectorAll<HTMLElement>("[data-grades]")) {
    for (const button of group.querySelectorAll<HTMLElement>("[data-grade]")) {
      button.addEventListener("click", () =>
        toggleGrade(
          shown[group.dataset.grades as Target],
          button.dataset.grade as Grade,
        ),
      );
    }
  }

  for (const name of ["main", "second"] as const) {
    let touchStart = 0;
    const picture = find(".picture", panes[name]);

    for (const button of panes[name].querySelectorAll("[data-open-live]")) {
      button.addEventListener("click", () => {
        shown.live = shown[name];
        showGrades();
        live.open(
          `${files}${shown.live}/output/index.html`,
          letterOf(shown.live),
          true,
        );
      });
    }
    picture.addEventListener(
      "touchstart",
      (event) => {
        touchStart = event.changedTouches[0].clientX;
      },
      { passive: true },
    );
    picture.addEventListener("touchend", (event) => {
      const distance = event.changedTouches[0].clientX - touchStart;
      if (Math.abs(distance) < SWIPE_DISTANCE) return;
      // Without this, the browser would also send a click and open the live result.
      event.preventDefault();
      goToSlide(slide + (distance < 0 ? 1 : -1));
    });
  }

  for (const button of slideButtons) {
    button.addEventListener("click", () =>
      goToSlide(Number(button.dataset.slide)),
    );
  }
  let isPointerChoice = false;
  compare.addEventListener("pointerdown", () => (isPointerChoice = true));
  compare.addEventListener("keydown", () => (isPointerChoice = false));
  compare.addEventListener("change", () => {
    shown.second = compare.value;
    showStage();
    // The list would take the next keys. With a keyboard, the focus must stay on it.
    if (isPointerChoice) compare.blur();
  });
  find("[data-next]").addEventListener("click", () => {
    const isDone = Object.keys(judgement.grades).length === items.size;
    if (isDone) location.assign(find<HTMLAnchorElement>("[data-results]").href);
    else selectNext();
  });
  find("[data-clear]").addEventListener("click", clearGrades);

  document.addEventListener("keydown", (event) => {
    const hasModifier = event.ctrlKey || event.metaKey || event.altKey;
    // The list uses the arrow keys and letters itself.
    if (live.isOpen() || hasModifier || event.target === compare) return;
    if (event.key === "ArrowLeft") goToSlide(slide - 1);
    if (event.key === "ArrowRight") goToSlide(slide + 1);

    // A key that stays down must not switch a grade on and off.
    if (event.repeat) return;
    const digit = /^Digit(\d)$/.exec(event.code)?.[1] ?? event.key;
    const grade = GRADES[Number(digit) - 1];
    if (grade) toggleGrade(shown.main, grade);
    // Layouts such as Greek have another letter on the N key.
    const isLatin = /^[a-z]$/i.test(event.key);
    if (isLatin ? event.key.toLowerCase() === "n" : event.code === "KeyN") {
      selectNext();
    }
  });

  showStage();
}
