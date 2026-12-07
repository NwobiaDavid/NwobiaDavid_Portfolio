import { useEffect, type MutableRefObject } from "react";
import type Lenis from "lenis";

// How hard the drag follows the scroll speed, and how it settles: a soft spring that
// overshoots a little, so a section landing after a jump wobbles once like a sheet let go.
const STIFFNESS = 0.14;
const DAMPING = 0.72;
// Pixels of drag per pixel scrolled in a frame, and the most it may ever reach.
const GAIN = 1.1;
const MAX = 90;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Where two sections meet, the boundary bends with the scroll speed and the content on
 *  either side trails behind it, as if the next page were being dragged in on a sheet.
 *  Driven straight from Lenis frames: nothing re-renders, and it rests when the page does. */
export function useSeamDrag(sectionRefs: MutableRefObject<HTMLElement[]>, lenis: Lenis | null, reduced: boolean) {
  useEffect(() => {
    if (!lenis || reduced) return;
    const root = lenis.rootElement;
    const els = sectionRefs.current;

    let lastY = lenis.scroll;
    let speed = 0; // px moved last frame
    let drag = 0; // the spring that follows it
    let vel = 0;
    let frame = 0;

    const paint = () => {
      const view = root.clientHeight;
      const rootTop = root.getBoundingClientRect().top;
      const still = Math.abs(drag) < 0.05;
      // A dialog over the page (fixed inside a section) must not move with it.
      const dialog = !!document.querySelector("[role=dialog], [aria-modal=true]");

      els.forEach((el, i) => {
        const body = el.firstElementChild as HTMLElement | null;
        const seam = el.querySelector<SVGPathElement>("[data-seam-path]");
        const shade = el.querySelector<SVGPathElement>("[data-seam-shade]");
        if (still || dialog) {
          if (body) body.style.transform = "";
          if (seam) seam.parentElement!.style.opacity = "0";
          return;
        }
        const rect = el.getBoundingClientRect();
        // Weight by how close this section's top edge is to the screen: the seam on
        // screen drags most, sections far away hardly move.
        const edge = (rect.top - rootTop) / view; // 0 at the top of the screen, 1 at the bottom
        const near = 1 - clamp(Math.abs(edge - 0.5) - 0.5, 0, 1);
        // The section entering trails the scroll; the one leaving above it lags half as much.
        const lag = drag * (0.55 + 0.45 * near);
        const stretch = 1 + Math.min(0.04, Math.abs(drag) * 0.0005) * near;
        if (body) {
          body.style.transformOrigin = drag > 0 ? "50% 0%" : "50% 100%";
          body.style.transform = `translate3d(0, ${lag * 0.6}px, 0) scaleY(${stretch})`;
        }
        if (i === 0 || !seam || !shade) return;
        // The boundary bows back against the direction of travel, trailing like the content.
        const bend = drag * near;
        const w = 1000;
        const mid = 60;
        const line = `M0 ${mid} Q${w / 2} ${mid + clamp(bend * 2, -110, 110)} ${w} ${mid}`;
        seam.setAttribute("d", line);
        shade.setAttribute("d", `${line} L${w} ${mid} L0 ${mid} Z`);
        seam.parentElement!.style.opacity = String(clamp(Math.abs(bend) / 18, 0, 1));
      });
    };

    const tick = () => {
      const y = lenis.scroll;
      speed = y - lastY;
      lastY = y;
      const target = clamp(speed * GAIN, -MAX, MAX);
      vel = (vel + (target - drag) * STIFFNESS) * DAMPING;
      drag += vel;
      paint();
      if (Math.abs(drag) < 0.05 && Math.abs(vel) < 0.05 && Math.abs(speed) < 0.05) {
        drag = 0;
        vel = 0;
        paint();
        frame = 0;
        return;
      }
      frame = requestAnimationFrame(tick);
    };

    const wake = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const off = lenis.on("scroll", wake);

    return () => {
      off();
      cancelAnimationFrame(frame);
      els.forEach((el) => {
        const body = el.firstElementChild as HTMLElement | null;
        if (body) body.style.transform = "";
      });
    };
  }, [lenis, reduced, sectionRefs]);
}
