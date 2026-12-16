/**
 * P10d: "let go first". Once armed it stays on until the action is seen released,
 * however long that takes; no timers. Used so one Collect hold can't carry through
 * a second airlock, and so a full bag is only announced once per hold.
 */
export class ReleaseLatch {
  private armed = false;

  arm(): void {
    this.armed = true;
  }

  /** Give it the action's state each frame; true while a fresh press is still owed. */
  read(held: boolean): boolean {
    if (!held) this.armed = false;
    return this.armed;
  }
}
