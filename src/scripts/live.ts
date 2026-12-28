/** Opens results in the sandboxed full-screen frame. */
export function createLiveViewer(root: HTMLElement) {
  const dialog = root.querySelector<HTMLDialogElement>("[data-live]")!;
  const frame = dialog.querySelector("iframe")!;
  const title = dialog.querySelector<HTMLElement>("[data-live-title]")!;

  dialog
    .querySelector("[data-close-live]")!
    .addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => frame.removeAttribute("src"));

  return {
    isOpen: (): boolean => dialog.open,
    open(address: string, name: string, isLetter = false): void {
      title.textContent = name;
      title.toggleAttribute("data-is-letter", isLetter);
      frame.src = address;
      dialog.showModal();
      // The result needs the focus to hear the arrow keys.
      frame.addEventListener("load", () => frame.focus(), { once: true });
    },
  };
}
