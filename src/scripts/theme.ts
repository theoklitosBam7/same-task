type Theme = "dark" | "light";

// The script in the head of Page.astro reads the same key before the first paint.
const STORAGE_KEY = "same-task-theme";

/** Without a choice from the visitor, the site follows the system. */
export function startThemeButton(button: HTMLButtonElement): void {
  const root = document.documentElement;
  const systemDark = matchMedia("(prefers-color-scheme: dark)");

  const systemTheme = (): Theme => (systemDark.matches ? "dark" : "light");
  const otherTheme = (): Theme => {
    const current = root.dataset.theme ?? systemTheme();
    return current === "dark" ? "light" : "dark";
  };

  function showTheme(): void {
    const label = `Use the ${otherTheme()} theme`;
    button.setAttribute("aria-label", label);
    button.title = label;

    const { backgroundColor } = getComputedStyle(document.body);
    for (const meta of document.querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"]',
    )) {
      meta.content = backgroundColor;
    }
  }

  function choose(theme: Theme): void {
    // The system's own theme needs no saved choice, so the site follows it again.
    const isSystem = theme === systemTheme();
    if (isSystem) delete root.dataset.theme;
    else root.dataset.theme = theme;

    try {
      if (isSystem) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Without storage, the choice lasts until the page closes.
    }
    showTheme();
  }

  button.addEventListener("click", () => choose(otherTheme()));
  systemDark.addEventListener("change", showTheme);
  showTheme();
}
