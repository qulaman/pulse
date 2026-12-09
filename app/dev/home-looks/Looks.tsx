"use client";

import { useEffect, useRef } from "react";

const CASES = {
  employee: [
    ["mix", "Всего понемногу"],
    ["busy", "Тяжёлый день"],
    ["soon", "Срок близко"],
    ["new", "Новая ждёт"],
    ["empty", "Дел нет"],
  ],
  head: [
    ["own", "Свои поручения ждут хода"],
    ["overdue", "Просрочки в отделе"],
    ["decisions", "Решения ждут"],
    ["quiet", "Тихий день"],
  ],
} as const;

const HEIGHT = { 393: 852, 412: 915 } as const;

type Who = keyof typeof CASES;

/** The page of pairs: a strip of switches on top, then the phones of both looks for every day of the list. */
export function Looks({ who, only, width, due }: { who: Who; only: string | null; width: 393 | 412; due: string | null }) {
  const all = CASES[who];
  const shown = all.filter(([name]) => only === null || name === only);
  const list = shown.length > 0 ? shown : all;
  const href = (next: { who?: Who; only?: string | null; width?: number }) => {
    const nextWho = next.who ?? who;
    const nextOnly = next.only === undefined ? (next.who ? null : only) : next.only;
    const nextWidth = next.width ?? width;
    const parts = [nextWho === "head" ? "who=head" : "", nextOnly ? `case=${nextOnly}` : "", nextWidth === 412 ? "w=412" : "", due && nextWho === "employee" ? `due=${due}` : ""].filter(Boolean);
    return `/dev/home-looks${parts.length > 0 ? `?${parts.join("&")}` : ""}`;
  };
  const chip = (on: boolean) => `rounded-full px-3.5 py-1.5 text-[14px] font-medium leading-5 ${on ? "bg-text text-bg" : "bg-surface-2 text-muted hover:text-text"}`;

  return (
    <div className="min-h-dvh bg-[#05070b] px-6 pb-16 pt-6 text-text" data-testid="home-looks">
      <header className="flex flex-wrap items-center gap-x-8 gap-y-3">
        <h1 className="font-display text-[22px] font-bold leading-7">Два вида главного экрана</h1>
        <nav className="flex items-center gap-1.5" aria-label="Чей экран">
          <a href={href({ who: "employee" })} className={chip(who === "employee")}>
            Сотрудник
          </a>
          <a href={href({ who: "head" })} className={chip(who === "head")}>
            Руководитель отдела
          </a>
        </nav>
        <nav className="flex flex-wrap items-center gap-1.5" aria-label="День">
          <a href={href({ only: null })} className={chip(shown.length !== 1)}>
            Все дни
          </a>
          {all.map(([name, caption]) => (
            <a key={name} href={href({ only: name })} className={chip(shown.length === 1 && shown[0][0] === name)}>
              {caption}
            </a>
          ))}
        </nav>
        <nav className="flex items-center gap-1.5" aria-label="Ширина телефона">
          <a href={href({ width: 393 })} className={chip(width === 393)}>
            393
          </a>
          <a href={href({ width: 412 })} className={chip(width === 412)}>
            412
          </a>
        </nav>
      </header>
      <p className="mt-2 text-[14px] leading-5 text-muted">Слева — как сейчас, справа — плоский вид; у каждого два телефона: первый экран и экран под ним. Верх экрана в обоих видах одинаков — разница в карточках ниже. Все четыре листаются вместе; кнопки работают в памяти страницы.</p>

      <div className="mt-8 flex flex-col gap-14 pl-2">
        {list.map(([name, caption]) => (
          <Pair key={`${who}-${name}-${width}`} who={who} name={name} caption={caption} width={width} due={who === "employee" ? due : null} />
        ))}
      </div>
    </div>
  );
}

/** How far down the second phone of a look stands: a screen further, less the room of the tab bar — nothing between the two is skipped. */
const further = (width: 393 | 412) => HEIGHT[width] - 110;

/**
 * One day in both looks, two phones a look: the first screen and the one under it. The top of a home —
 * the line of the state and the card that leads — is the same in both looks by design; where they
 * part is the column of cards below, so the page shows it without a scroll. The four frames are the
 * same page and scroll as one: each keeps its own distance from the first.
 */
function Pair({ who, name, caption, width, due }: { who: Who; name: string; caption: string; width: 393 | 412; due: string | null }) {
  const frames = useRef<(HTMLIFrameElement | null)[]>([null, null, null, null]);
  // where this page has just put each frame: a scroll that only arrives there is not the person's
  const put = useRef<(number | null)[]>([null, null, null, null]);
  const base = `${who === "head" ? "/dev/home-head" : "/dev/home"}?case=${name}&bare${due ? `&due=${due}` : ""}`;
  const step = further(width);

  // a frame may have loaded before this page came alive, and loads again on every reload of its own:
  // the listener is put on the window it holds now and again on each `load`
  useEffect(() => {
    const offsets = [0, step, 0, step];
    const undo: (() => void)[] = [];
    const lead = (from: number) => {
      const own = frames.current[from]?.contentWindow;
      if (!own) return;
      const top = own.scrollY - offsets[from];
      frames.current.forEach((frame, index) => {
        const other = frame?.contentWindow;
        if (index === from || !other) return;
        const want = Math.max(0, top + offsets[index]);
        if (Math.abs(other.scrollY - want) < 1) return;
        put.current[index] = want;
        other.scrollTo(0, want);
      });
    };
    frames.current.forEach((frame, index) => {
      if (!frame) return;
      let bound: Document | null = null;
      let tries: ReturnType<typeof setInterval> | null = null;
      const onScroll = () => {
        const own = frame.contentWindow;
        if (!own) return;
        const was = put.current[index];
        put.current[index] = null;
        // the frame was moved by its partner (or stopped short at its own end): it does not answer back
        if (was !== null && own.scrollY <= was + 1) return;
        lead(index);
      };
      const bind = () => {
        const own = frame.contentWindow;
        const page = frame.contentDocument;
        // the frame's window stays the same object over its reloads; its document is the page that is in it now
        if (!own || !page || page === bound) return;
        bound = page;
        // a phone has no scrollbar: with a computer's one in the frame the screen would be 15 px narrower than on a phone
        page.documentElement.style.scrollbarWidth = "none";
        own.addEventListener("scroll", onScroll, { passive: true });
        // the second phone of a look starts a screen down — once the day has been read and the page is that tall
        if (offsets[index] === 0) return;
        let left = 40;
        if (tries) clearInterval(tries);
        tries = setInterval(() => {
          left -= 1;
          const tall = (frame.contentDocument?.documentElement.scrollHeight ?? 0) > HEIGHT[width] + 40;
          if (tall && frame.contentWindow && frame.contentWindow.scrollY === 0) {
            put.current[index] = offsets[index];
            frame.contentWindow.scrollTo(0, offsets[index]);
          }
          if ((tall || left <= 0) && tries) {
            clearInterval(tries);
            tries = null;
          }
        }, 250);
      };
      bind();
      frame.addEventListener("load", bind);
      undo.push(() => {
        if (tries) clearInterval(tries);
        frame.removeEventListener("load", bind);
        frame.contentWindow?.removeEventListener("scroll", onScroll);
      });
    });
    return () => undo.forEach((run) => run());
  }, [step, width]);

  const phone = (index: number, look: "glow" | "calm", label: string) => (
    <figure className="m-0 flex flex-col gap-2.5">
      <figcaption className="pl-3 text-[12px] font-medium leading-4 text-muted">{label}</figcaption>
      <div className="overflow-hidden rounded-[44px] bg-bg shadow-[0_0_0_1px_rgba(255,255,255,0.12),0_0_0_9px_#11151c,0_0_0_10px_rgba(255,255,255,0.07),0_30px_80px_-20px_rgba(0,0,0,0.9)]" style={{ width, height: HEIGHT[width] }}>
        <iframe
          ref={(node) => {
            frames.current[index] = node;
          }}
          src={`${base}&look=${look}`}
          title={`${caption} — ${look === "glow" ? "как сейчас" : "плоский"}, ${label}`}
          width={width}
          height={HEIGHT[width]}
          className="block border-0"
          data-testid={index % 2 === 0 ? `looks-${name}-${look}` : `looks-${name}-${look}-further`}
        />
      </div>
    </figure>
  );
  const look = (first: number, which: "glow" | "calm", title: string, note: string) => (
    <div className="flex flex-col gap-3">
      <p className="flex items-baseline gap-2.5 pl-3">
        <span className="font-display text-[15px] font-bold uppercase leading-5 tracking-[0.08em] text-text">{title}</span>
        <span className="text-[13px] leading-5 text-muted">{note}</span>
      </p>
      <div className="flex gap-5">
        {phone(first, which, "первый экран")}
        {phone(first + 1, which, "экраном ниже")}
      </div>
    </div>
  );

  return (
    <section className="flex flex-col gap-4" data-testid={`looks-pair-${name}`}>
      <h2 className="pl-3 text-[18px] font-semibold leading-6">{caption}</h2>
      <div className="flex flex-wrap gap-x-12 gap-y-10">
        {look(0, "glow", "Как сейчас", "каждая карточка в цвете своей стадии")}
        {look(2, "calm", "Плоский", "цвет — у строки состояния и главной карточки; остальное — ровные пластины")}
      </div>
    </section>
  );
}
