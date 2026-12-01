"use client";

import {
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

import { haptic } from "@/lib/haptics";

import s from "./device.module.css";

/**
 * The parts of the remote, as components. The page composes them; nothing here knows about `tv_state`.
 *
 * Flat planes in the wall's and the phone's own language (D-247): a key is a rounded plane that sinks a little
 * under the finger with a tick of the haptics, the lit one stands in the accent's frame — the way the wall marks
 * «today»; the receipt is one dot that blinks while a command travels.
 */

export function Body({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`${s.body} ${className}`}>{children}</div>;
}

export type LedTone = "ok" | "warn" | "danger" | "muted" | "accent" | "off";

const LED_COLOR: Record<LedTone, string> = {
  ok: "var(--ok)",
  warn: "var(--warn)",
  danger: "var(--danger)",
  muted: "var(--text-muted)",
  accent: "var(--accent)",
  off: "transparent",
};

/** The receipt dot. `blink` while a command is in flight — the only looped animation on the remote. */
export function Led({ tone, blink = false, className = "" }: { tone: LedTone; blink?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={[s.led, tone === "off" ? s.ledOff : "", blink ? s.blink : "", className].join(" ")}
      style={{ ["--led" as string]: LED_COLOR[tone] }}
    />
  );
}

export function Lcd({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`${s.lcd} ${className}`}>{children}</div>;
}

/** Text on the «now» plane that is not the headline: the eyebrow, a hint. */
export function LcdDim({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`${s.lcdDim} ${className}`}>{children}</span>;
}

/** How much of the focus is left, 0..1; scaleX only. */
export function Gauge({ ratio }: { ratio: number }) {
  return (
    <div className={s.gauge} aria-hidden>
      <div className={s.gaugeFill} style={{ transform: `scaleX(${Math.min(1, Math.max(0, ratio))})` }} />
    </div>
  );
}

type KeyProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> & {
  /** Lit: this is the current state (the active scene, the current mode). */
  on?: boolean;
  round?: boolean;
  tall?: boolean;
  icon?: ReactNode;
};

/**
 * A key. Press state is tracked by hand rather than with `:active`: iOS does not apply `:active` to a button
 * without a touch listener, and the haptic tick belongs to the moment the key sinks, not to the click that
 * comes on release.
 */
export function Key({
  on = false,
  round = false,
  tall = false,
  icon,
  children,
  disabled,
  className = "",
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onKeyDown,
  onKeyUp,
  ...rest
}: KeyProps) {
  const [pressed, setPressed] = useState(false);

  const down = (event: PointerEvent<HTMLButtonElement>) => {
    if (!disabled) {
      setPressed(true);
      haptic(10);
    }
    onPointerDown?.(event);
  };
  const up = (handler?: (event: PointerEvent<HTMLButtonElement>) => void) => (event: PointerEvent<HTMLButtonElement>) => {
    setPressed(false);
    handler?.(event);
  };
  const keyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if ((event.key === " " || event.key === "Enter") && !disabled) setPressed(true);
    onKeyDown?.(event);
  };
  const keyUp = (event: KeyboardEvent<HTMLButtonElement>) => {
    setPressed(false);
    onKeyUp?.(event);
  };

  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={on || undefined}
      data-pressed={pressed || undefined}
      className={[s.key, on ? s.keyOn : "", round ? s.round : "", tall ? s.tall : "", className].join(" ")}
      onPointerDown={down}
      onPointerUp={up(onPointerUp)}
      onPointerLeave={up(onPointerLeave)}
      onPointerCancel={up(onPointerCancel)}
      onKeyDown={keyDown}
      onKeyUp={keyUp}
      {...rest}
    >
      <span className={s.face}>
        {icon ? <span aria-hidden className="inline-flex">{icon}</span> : null}
        {children}
      </span>
    </button>
  );
}

/** A small dot of state beside a word. */
export function Dot({ on, tone = "accent" }: { on: boolean; tone?: "accent" | "danger" }) {
  return <span aria-hidden className={`${s.dot} ${on ? (tone === "danger" ? s.dotDanger : s.dotOn) : ""}`} />;
}

/**
 * A switch row. The whole row is the control: title, value and knob toggle together, so the thumb does not
 * have to find the track. `tone` is what «on» means: `warn` — a state to remember to switch off (a guest in the
 * office, the wall kept awake at night), `accent` — a mode that is simply on (the round).
 */
export function Switch({
  on,
  title,
  value,
  icon,
  tone = "warn",
  disabled,
  onToggle,
  ...rest
}: {
  on: boolean;
  title: string;
  value: string;
  icon?: ReactNode;
  tone?: "warn" | "accent";
  disabled?: boolean;
  onToggle: (next: boolean) => void;
  [data: `data-${string}`]: string | undefined;
}) {
  const lit = tone === "warn" ? "var(--warn)" : "var(--accent)";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      className={s.panel}
      style={{ ["--switch" as string]: lit }}
      onPointerDown={() => {
        if (!disabled) haptic([8, 20, 8]);
      }}
      onClick={() => onToggle(!on)}
      {...rest}
    >
      {icon ? (
        <span aria-hidden className="inline-flex shrink-0" style={{ color: on ? lit : "var(--text-muted)" }}>
          {icon}
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[15px] font-semibold leading-5 tracking-[-0.01em]">{title}</span>
        <span className="block truncate text-[13px] leading-4" style={{ color: on && tone === "warn" ? lit : "var(--text-muted)" }}>
          {value}
        </span>
      </span>
      <span aria-hidden className={`${s.track} ${on ? s.trackOn : ""}`}>
        <span className={s.knob} />
      </span>
    </button>
  );
}

/** A section of the remote: air above it and its name. */
export function Seam({ label }: { label: string }) {
  return (
    <>
      <div className={s.seam} aria-hidden />
      <p className={`${s.print} px-1`}>{label}</p>
    </>
  );
}

/** The search slot; the input is the caller's. */
export function Slot({ children }: { children: ReactNode }) {
  return <label className={s.slot}>{children}</label>;
}

/** The people keypad's grid and the parts of a person key. */
export const padClass = s.pad;
export const personKeyClass = s.person;

export function Avatar({ initials }: { initials: string }) {
  return (
    <span aria-hidden className={s.avatar}>
      {initials}
    </span>
  );
}

export function PersonName({ children }: { children: ReactNode }) {
  return <span className={s.personName}>{children}</span>;
}
