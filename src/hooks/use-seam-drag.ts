import { useEffect, useRef, type MutableRefObject } from "react";

// How far the seam bows per pixel the page has been pulled past a section's edge, and the
// most it may bow.
const BOW = 1.4;
const MAX_BOW = 140;
// How closely the bow follows the pull (a share of the gap closed each frame), and how fast
// it vanishes once the page lets go and snaps.
const FOLLOW = 0.28;
const RELEASE = 0.55;

export interface SeamDrag {
  /** The page is being pulled past the seam at the top of section `index` by `amount` px
   *  (positive when pulled down into the next section, negative when pulled back up). */
  pull: (index: number, amount: number) => void;
  /** The pull ran out without moving on: ease the seam back flat. */
  settle: () => void;
  /** The page snapped to a section: the seam lets go and disappears at once. */
  release: () => void;
}

/** While the reader pulls against a section's edge, the seam with the next section bows
 *  toward them like a sheet being dragged, and the next section's content leans in after
 *  it. When the pull wins and the page snaps, the seam lets go. Painted straight onto the
 *  DOM each frame; nothing re-renders, and it sleeps when flat. */
export function useSeamDrag(sectionRefs: MutableRefObject<HTMLElement[]>, reduced: boolean): SeamDrag {
  const state = useRef({ index: -1, painted: -1, target: 0, value: 0, releasing: false, frame: 0 });
  const wakeRef = useRef<() => void>(() => {});

  const api = useRef<SeamDrag>({
    pull: (index, amount) => {
      const s = state.current;
      if (s.index !== index) s.value = 0;
      s.index = index;
      s.target = amount;
      s.releasing = false;
      wakeRef.current();
    },
    settle: () => {
      state.current.target = 0;
      wakeRef.current();
    },
    release: () => {
      state.current.target = 0;
      state.current.releasing = true;
      wakeRef.current();
    },
  });

  useEffect(() => {
    if (reduced) return;
    const s = state.current;

    const paint = (index: number, value: number) => {
      const el = sectionRefs.current[index];
      if (!el) return;
      const svg = el.querySelector<SVGSVGElement>("svg.seam");
      const line = el.querySelector<SVGPathElement>("[data-seam-path]");
      const shade = el.querySelector<SVGPathElement>("[data-seam-shade]");
      const body = el.firstElementChild as HTMLElement | null;
      const bow = Math.max(-MAX_BOW, Math.min(MAX_BOW, value * BOW));
      const flat = Math.abs(bow) < 0.5;
      if (line && shade && svg) {
        // Pulled down, the next sheet rises in the middle; pulled up, the seam sags.
        const d = `M0 60 Q500 ${60 - bow * 2} 1000 60`;
        line.setAttribute("d", d);
        shade.setAttribute("d", `${d} Z`);
        svg.style.opacity = flat ? "0" : String(Math.min(1, Math.abs(bow) / 12));
      }
      if (body) body.style.transform = flat ? "" : `translate3d(0, ${-bow * 0.35}px, 0)`;
    };

    const tick = () => {
      if (s.releasing) s.value *= RELEASE;
      else s.value += (s.target - s.value) * FOLLOW;
      const done = Math.abs(s.value - s.target) < 0.3 && Math.abs(s.target) < 0.3;
      if (done) s.value = 0;
      // A pull moved on to another seam: flatten the one it left.
      if (s.painted >= 0 && s.painted !== s.index) paint(s.painted, 0);
      s.painted = s.index;
      paint(s.index, s.value);
      if (done) {
        s.frame = 0;
        s.releasing = false;
        return;
      }
      s.frame = requestAnimationFrame(tick);
    };

    wakeRef.current = () => {
      if (!s.frame && s.index >= 0) s.frame = requestAnimationFrame(tick);
    };

    return () => {
      cancelAnimationFrame(s.frame);
      s.frame = 0;
      s.value = 0;
      if (s.index >= 0) paint(s.index, 0);
      wakeRef.current = () => {};
    };
  }, [reduced, sectionRefs]);

  return api.current;
}
