import { memo } from "react";

import s from "./tv.module.css";

/**
 * The field round the mark on «Сегодня»: the wall's take on the waiting screen behind the mark on the phone
 * (components/pulse/IdleField.tsx, D-206) — three faint dotted orbits and, riding them, small copies of the mark
 * (a dot in a ring) and motes, each orbit turning at its own slow pace, the middle one the other way. It makes the
 * mark the character of its half of the scene instead of a sign standing in the dark; like the phone's, it means
 * nothing — decoration.
 *
 * The field has no colour of its own: the mark changes colour with its state (the company's accent, gold, amber),
 * and the wall's quiet grey stands beside any of them. On the wall colour is a role — the accent is «сейчас»,
 * gold is points — so nothing here borrows one.
 *
 * Cheap on purpose (this screen runs for months): an orbit with everything on it is one element that turns —
 * three layers for the whole field, `transform` only, the compositor's alone (tv.module.css). No script and no
 * state, memoised by its one number.
 */

/** What rides an orbit: `at` — where on the turn it stands, a share of it; `d` — its size as a share of the mark's box. */
type Rider = { at: number; kind: "mark" | "dot"; d: number; ink: number };

/** The orbits as shares of the mark's box (its ring is 0.5, its light reaches about 0.93) and the seconds of one turn. */
const ORBITS: readonly { r: number; turn: number; riders: readonly Rider[] }[] = [
  {
    r: 0.72,
    turn: 96,
    riders: [
      { at: 0.1, kind: "mark", d: 0.062, ink: 0.85 },
      { at: 0.62, kind: "dot", d: 0.022, ink: 0.7 },
    ],
  },
  {
    r: 0.86,
    turn: -150,
    riders: [
      { at: 0.32, kind: "dot", d: 0.026, ink: 0.75 },
      { at: 0.78, kind: "mark", d: 0.072, ink: 0.9 },
      { at: 0.95, kind: "dot", d: 0.018, ink: 0.6 },
    ],
  },
  {
    r: 0.99,
    turn: 210,
    riders: [
      { at: 0.18, kind: "mark", d: 0.052, ink: 0.7 },
      { at: 0.5, kind: "dot", d: 0.024, ink: 0.65 },
      { at: 0.84, kind: "dot", d: 0.02, ink: 0.55 },
    ],
  },
];

/** How far the field reaches from the mark's middle, as a share of the mark's box. */
export const TV_FIELD_REACH = 1.03;

export const TvField = memo(function TvField({ sizeVh }: { /** the mark's box, vh */ sizeVh: number }) {
  return (
    <span aria-hidden className={s.field} data-testid="tv-field">
      {ORBITS.map((orbit, n) => {
        const r = orbit.r * sizeVh;
        return (
          <span
            key={orbit.r}
            className={s.orbit}
            style={{
              width: `${(r * 2).toFixed(2)}vh`,
              height: `${(r * 2).toFixed(2)}vh`,
              margin: `${(-r).toFixed(2)}vh 0 0 ${(-r).toFixed(2)}vh`,
              animationDuration: `${Math.abs(orbit.turn)}s`,
              animationDirection: orbit.turn < 0 ? "reverse" : undefined,
            }}
          >
            <svg className="absolute inset-0 h-full w-full" viewBox="-1 -1 2 2">
              {/* dots of one size on every orbit: the drawing's unit is the orbit's own radius */}
              <circle
                r="0.995"
                fill="none"
                stroke="currentColor"
                strokeWidth={(0.0055 / orbit.r).toFixed(4)}
                strokeDasharray={`0.0001 ${((n === 1 ? 0.034 : 0.024) / orbit.r).toFixed(4)}`}
                strokeLinecap="round"
                opacity={0.5 - n * 0.1}
              />
            </svg>
            {orbit.riders.map((rider) => {
              const angle = rider.at * 2 * Math.PI;
              const d = rider.d * sizeVh;
              return (
                <i
                  key={rider.at}
                  className={s.rider}
                  data-kind={rider.kind}
                  style={{
                    left: `${(50 + Math.cos(angle) * 50).toFixed(2)}%`,
                    top: `${(50 + Math.sin(angle) * 50).toFixed(2)}%`,
                    width: `${d.toFixed(2)}vh`,
                    height: `${d.toFixed(2)}vh`,
                    margin: `${(-d / 2).toFixed(2)}vh 0 0 ${(-d / 2).toFixed(2)}vh`,
                    opacity: rider.ink,
                  }}
                />
              );
            })}
          </span>
        );
      })}
    </span>
  );
});
