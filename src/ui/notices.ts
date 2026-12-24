/**
 * Who speaks, and when (P41). The game has some 240 places that can put up a notice, and they used to pile up four deep.
 * Now there are two lanes, one notice in each:
 *
 *   replies  what a press just did, and warnings. At once, short, and the newest wins. A warning goes first.
 *   stories  places, lessons and news from home. One after another, and only while nobody else is speaking.
 *
 * Whatever a story lane never got to say is kept in `lately`, which the Field kit shows. No drawing here: `hud.ts` does that.
 */

/**
 * item, scan, done and warn are replies. The others are stories: a place just reached goes first and steps in front of a
 * lesson (big), and the place before it is not mentioned any more; news gives way to the others and makes no sound.
 */
export type NoticeKind = 'item' | 'scan' | 'done' | 'warn' | 'place' | 'big' | 'news' | 'home';

export interface NoticeMerge {
  group: string;
  item: string;
  summary: (items: string[]) => string;
}

export interface Notice {
  id: number;
  text: string;
  kind: NoticeKind;
  /** Seconds it stays up, and how many of them are left. */
  life: number;
  left: number;
  /** Seconds spent waiting for its turn. */
  waited: number;
  base: string;
  count: number;
  group?: string;
  items: string[];
}

const STORIES: readonly NoticeKind[] = ['place', 'big', 'news', 'home'];
export const isStory = (kind: NoticeKind): boolean => STORIES.includes(kind);

/** A story that has waited this long is about somewhere else by now: it is only kept in `lately`. */
export const STORY_WAIT = 30;
export const PLACE_WAIT = 8;
const REPLY_WAIT = 6;
const MOST_STORIES = 6;
const MOST_REPLIES = 3;
const GAP = 0.6;
export const LATELY = 12;

const words = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** How long a notice stays up: about a quarter of a second a word. */
export function lifeOf(text: string, kind: NoticeKind): number {
  const least = kind === 'home' ? 5.4 : kind === 'big' || kind === 'place' ? 4.2 : kind === 'item' ? 2.2 : 3.2;
  return Math.min(14, Math.max(least, words(text) * (kind === 'item' || kind === 'scan' ? 0.2 : 0.28)));
}

export class NoticeDesk {
  story: Notice | null = null;
  reply: Notice | null = null;
  /** The newest first. */
  readonly lately: string[] = [];
  private stories: Notice[] = [];
  private replies: Notice[] = [];
  private nextId = 1;
  private gap = 0;

  constructor(private readonly onShow: (kind: NoticeKind) => void = () => {}) {}

  /** A story is up, or waiting for its turn. */
  get speaking(): boolean {
    return !!this.story || this.stories.length > 0;
  }

  say(text: string, kind: NoticeKind = 'item', merge?: NoticeMerge): void {
    const story = isStory(kind);
    const lane = [story ? this.story : this.reply, ...(story ? this.stories : this.replies)].filter((n): n is Notice => !!n);
    const same = lane.find((n) => (merge ? n.group === merge.group : !n.group && n.base === text));
    if (same) {
      if (merge) {
        same.items.push(merge.item);
        same.text = merge.summary(same.items);
      } else {
        same.count++;
        same.text = `${text} ×${same.count}`;
      }
      same.life = same.left = lifeOf(same.text, kind);
      return;
    }
    const life = lifeOf(text, kind);
    const fresh: Notice = { id: this.nextId++, text, kind, life, left: life, waited: 0, base: text, count: 1, group: merge?.group, items: merge ? [merge.item] : [] };
    if (kind === 'place') {
      for (const n of this.stories.filter((q) => q.kind === 'place')) this.keep(n.text);
      this.stories = this.stories.filter((n) => n.kind !== 'place');
      if (this.story?.kind === 'place') this.endStory();
      else if (this.story) this.stepBack();
      this.gap = 0;
      this.stories.unshift(fresh);
    } else if (story) {
      // News waits behind everything else.
      const at = kind === 'news' ? -1 : this.stories.findIndex((n) => n.kind === 'news');
      if (at < 0) this.stories.push(fresh);
      else this.stories.splice(at, 0, fresh);
      while (this.stories.length > MOST_STORIES) this.keep(this.stories.pop()!.text);
    } else if (kind === 'warn') {
      this.endReply();
      this.replies.unshift(fresh);
    } else {
      this.replies.push(fresh);
      while (this.replies.length > MOST_REPLIES) this.replies.splice(Math.max(0, this.replies.findIndex((n) => n.kind !== 'warn')), 1);
    }
  }

  /** Something a card or a person has already said: kept to read again, never put up. */
  keep(text: string): void {
    const at = this.lately.indexOf(text);
    if (at >= 0) this.lately.splice(at, 1);
    this.lately.unshift(text);
    this.lately.length = Math.min(this.lately.length, LATELY);
  }

  /** Take down, or never put up, anything that starts with these words. */
  dismiss(startsWith: string): void {
    const hit = (n: Notice | null) => !!n && n.base.startsWith(startsWith);
    if (hit(this.story)) this.story = null;
    if (hit(this.reply)) this.reply = null;
    this.stories = this.stories.filter((n) => !hit(n));
    this.replies = this.replies.filter((n) => !hit(n));
  }

  /** The player closed it, or a screen cleared it away. */
  close(id: number): void {
    if (this.story?.id === id) this.endStory();
    if (this.reply?.id === id) this.endReply();
  }

  /**
   * `covered`: a menu or a big card hides everything, so nothing's time runs out (a warning still gets through a card).
   * `quiet`: somebody else is speaking (Linnea, a card, a page), so stories wait.
   */
  tick(dt: number, covered: boolean, quiet: boolean): void {
    if (this.story && (covered || quiet)) {
      this.stepBack();
    }
    // A place grows old even while others speak: by then he may have swum on.
    if (quiet && !covered) for (const n of this.stories) if (n.kind === 'place') n.waited += dt;
    if (!covered && !quiet) {
      if (this.story && (this.story.left -= dt) <= 0) this.endStory();
      for (const n of this.stories) n.waited += dt;
      const late = this.stories.filter((n) => n.waited > (n.kind === 'place' ? PLACE_WAIT : STORY_WAIT));
      if (late.length) {
        for (const n of late) this.keep(n.text);
        this.stories = this.stories.filter((n) => !late.includes(n));
      }
      this.gap = Math.max(0, this.gap - dt);
      if (!this.story && !this.gap && this.stories.length) {
        this.story = this.stories.shift()!;
        this.onShow(this.story.kind);
      }
    }
    if (covered && this.replies[0]?.kind !== 'warn' && this.reply?.kind !== 'warn') return;
    if (this.reply && (this.reply.left -= dt) <= 0) this.endReply();
    for (const n of this.replies) n.waited += dt;
    this.replies = this.replies.filter((n) => n.kind === 'warn' || n.waited <= REPLY_WAIT);
    if (this.reply && this.replies.length) {
      // The next one takes over as soon as this one has been up long enough to read at a glance.
      const up = this.reply.life - this.reply.left;
      if (up >= Math.max(0.9, words(this.reply.text) * (this.reply.kind === 'warn' ? 0.28 : 0.16))) this.endReply();
    }
    if (!this.reply && this.replies.length && (!covered || this.replies[0].kind === 'warn')) {
      this.reply = this.replies.shift()!;
      this.onShow(this.reply.kind);
    }
  }

  /** Cut off early, a story starts again afterwards. Mostly read, it is done. */
  private stepBack(): void {
    const cut = this.story!;
    if (cut.left <= cut.life * 0.35) return this.endStory();
    this.story = null;
    cut.left = cut.life;
    this.stories.unshift(cut);
  }

  private endStory(): void {
    if (this.story) this.keep(this.story.text);
    this.story = null;
    this.gap = GAP;
  }

  private endReply(): void {
    // Small receipts are not worth reading twice.
    if (this.reply && (this.reply.kind === 'warn' || this.reply.kind === 'done')) this.keep(this.reply.text);
    this.reply = null;
  }
}
