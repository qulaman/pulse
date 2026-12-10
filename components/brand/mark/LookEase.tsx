"use client";

import { Component, createRef, type ReactNode } from "react";

/**
 * A look is never cut.
 *
 * The pupil's own looks are CSS loops (`bk-wander`, `bk-sweep`…), and so is the lean of the ring
 * after it. A loop that is taken off — an act brings a look of its own, the screen gives a `gaze`,
 * the face turns to a state that does not look about — ends where it stood: the pupil would be back
 * in the middle in the next frame, up to 12 px away. A transition cannot soften that (a browser starts
 * none when an animation is removed), so this part does it: it stands round the node that carries
 * the look, reads where that node is just before the look changes and where the new look starts, and
 * lets the difference run out on itself — one short compositor animation of one node, played once.
 * The new look plays underneath from its own first frame; nothing waits for the glide.
 *
 * Nothing runs per frame and nothing is read while the look stays the same: `sig` is the look's
 * `animation` string, and only a change of it is looked at. A class, because the moment «just before
 * the DOM changes» is `getSnapshotBeforeUpdate` and hooks have no such moment.
 *
 * The other client part of the mark is `GlyphSwap`.
 */
type Props = {
  /** the look of the node inside, as its `animation` string; "" — none */
  sig: string;
  /** false — an avatar: its looks are a pixel long, nothing is read or eased */
  on?: boolean;
  children: ReactNode;
};

type Pose = { x: number; y: number };

/** `--ease-out` over a little less than the pupil's own glance and settle: off at once, home softly. */
const GLIDE_MS = 240;
const GLIDE_EASE = "cubic-bezier(0.2, 0, 0, 1)";
/** A look that ends this near to where the next one starts needs no glide, in the mark's own 240-box px. */
const NEAR_PX = 0.75;

/** Where a node has been moved to by its transform — the translation alone: a look is a move, its squash is a few per cent. */
function poseOf(node: Element | null | undefined): Pose {
  if (!node) return { x: 0, y: 0 };
  const value = getComputedStyle(node).transform;
  if (!value || value === "none") return { x: 0, y: 0 };
  const matrix = new DOMMatrixReadOnly(value);
  return { x: matrix.m41, y: matrix.m42 };
}

export class LookEase extends Component<Props, object, Pose | null> {
  private box = createRef<HTMLSpanElement>();
  private glide: Animation | null = null;

  /** Just before the look changes: where the pupil (or the ring) stands — its look and what is left of a glide still running. */
  getSnapshotBeforeUpdate(previous: Readonly<Props>): Pose | null {
    if (this.props.on === false || previous.sig === this.props.sig) return null;
    const box = this.box.current;
    if (!box) return null;
    const look = poseOf(box.firstElementChild);
    const left = this.glide?.playState === "running" ? poseOf(box) : { x: 0, y: 0 };
    return { x: look.x + left.x, y: look.y + left.y };
  }

  componentDidUpdate(_previous: Readonly<Props>, _state: Readonly<object>, before: Pose | null | undefined): void {
    if (!before) return;
    const box = this.box.current;
    if (!box || typeof box.animate !== "function") return;
    this.glide?.cancel();
    this.glide = null;
    // a look gone from the middle to nothing has nowhere to glide from: the one case that reads nothing more
    if (this.props.sig === "" && Math.hypot(before.x, before.y) < NEAR_PX) return;
    const after = poseOf(box.firstElementChild);
    const dx = before.x - after.x;
    const dy = before.y - after.y;
    if (Math.hypot(dx, dy) < NEAR_PX) return;
    this.glide = box.animate([{ transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)` }, { transform: "translate(0px, 0px)" }], {
      duration: GLIDE_MS,
      easing: GLIDE_EASE,
    });
  }

  componentWillUnmount(): void {
    this.glide?.cancel();
  }

  render(): ReactNode {
    return (
      <span ref={this.box} className="bk-p bk-ease">
        {this.props.children}
      </span>
    );
  }
}
