/**
 * orb-ui sizes its canvas from getBoundingClientRect, which includes any CSS
 * scale on a parent. Report the unscaled box so scaled orbs keep a full-size canvas.
 */
export function reportUnscaledSize(container: HTMLElement | null) {
  container?.querySelectorAll<HTMLElement>('[data-orb-ui-slot="root"]').forEach((root) => {
    root.getBoundingClientRect = () => new DOMRect(0, 0, root.offsetWidth, root.offsetHeight);
  });
}

/**
 * Lets the stage decide how often an orb redraws: 0 pauses it, 1 is every frame,
 * 3 is every third. A paused canvas keeps its last picture. Orb UI itself is untouched.
 */
export function throttleOrb(container: HTMLElement): (every: number) => void {
  let every = 1;
  let n = 0;
  container.querySelectorAll("canvas").forEach((canvas) => {
    const gl = canvas.getContext("webgl");
    if (!gl) return;
    const draw = WebGLRenderingContext.prototype.drawArrays;
    gl.drawArrays = (mode, first, count) => {
      if (every && n++ % every === 0) draw.call(gl, mode, first, count);
    };
  });
  return (next) => {
    if (next !== every) n = 0;
    every = next;
  };
}
