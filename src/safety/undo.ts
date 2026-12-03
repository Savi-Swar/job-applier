/** Per-action undo stack for reversible DOM edits (DESIGN.md section 3.1, principle 5). */

export type UndoKind = "text" | "select" | "radio" | "checkbox" | "file";

export interface UndoEntry {
  el: HTMLElement;
  kind: UndoKind;
  prev: string | boolean;
  actionId: string;
}

export type ValueSetter = (el: HTMLElement, value: string) => void;

export class UndoStack {
  readonly #entries: UndoEntry[] = [];
  readonly #setValue: ValueSetter;

  constructor(setValue: ValueSetter) {
    this.#setValue = setValue;
  }

  get size(): number {
    return this.#entries.length;
  }

  record(entry: UndoEntry): void {
    this.#entries.push(entry);
  }

  /** Undo every recorded edit, newest first. Returns how many were reverted. */
  undoAll(): number {
    let n = 0;
    for (const u of this.#entries.reverse()) {
      try {
        if (u.kind === "radio" || u.kind === "checkbox") {
          (u.el as HTMLInputElement).checked = u.prev === true;
          u.el.dispatchEvent(new Event("change", { bubbles: true }));
        } else if (u.kind === "select") {
          (u.el as HTMLSelectElement).value = String(u.prev);
          u.el.dispatchEvent(new Event("change", { bubbles: true }));
        } else if (u.kind === "file") {
          (u.el as HTMLInputElement).value = "";
          u.el.dispatchEvent(new Event("change", { bubbles: true }));
        } else {
          this.#setValue(u.el, String(u.prev));
        }
        u.el.style.outline = "";
        n++;
      } catch {
        /* element may be gone; keep going */
      }
    }
    this.#entries.length = 0;
    return n;
  }

  clear(): void {
    this.#entries.length = 0;
  }
}
