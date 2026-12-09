"use client";

import { useState, type ReactNode } from "react";

import {
  ActionButton,
  Badge,
  Burst,
  CardHead,
  Countdown,
  DayRing,
  DeadlineCard,
  Fold,
  HOME_ICON_NAMES,
  HomeIcon,
  Kicker,
  LineRow,
  Meter,
  Quote,
  Receipt,
  Ring,
  Rise,
  SectionHead,
  StatTile,
  TimeBar,
  TimeFoot,
  TimeLeft,
  ToneCard,
  useStamps,
  Verdict,
  WeekStrip,
} from "@/components/home/kit";
import { weekOf } from "@/lib/home/day";
import type { Tone } from "@/lib/tasks/tone";
import { useHydrated } from "@/lib/useHydrated";

const H = 3_600_000;
const TONES: Tone[] = ["fresh", "ok", "warn", "danger", "redo", "gold", "muted"];
const LOUD_TONES: readonly Tone[] = ["fresh", "redo", "danger"];
const SAMPLE: Partial<Record<Tone, { icon: "inbox" | "work" | "flame" | "alarm" | "rework" | "medal" | "review"; label: string }>> = {
  fresh: { icon: "inbox", label: "Ожидает принятия" },
  ok: { icon: "work", label: "Принято · в работе" },
  warn: { icon: "flame", label: "Срок близко" },
  danger: { icon: "alarm", label: "Просрочено" },
  redo: { icon: "rework", label: "Доработка" },
  gold: { icon: "medal", label: "Принята директором" },
  muted: { icon: "review", label: "На проверке" },
};

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <p className="px-1 font-mono text-[12px] leading-4 text-muted">{title}</p>
      {children}
    </section>
  );
}

/** /dev/home?view=kit — the dashboard's kit on one sheet: what the two homes are built of. */
export function KitSheet() {
  // the sheet is said against the browser's clock: nothing of it is drawn on the server
  return useHydrated() ? <Sheet /> : null;
}

function Sheet() {
  const [at] = useState(() => Date.now());
  const iso = (hours: number) => new Date(at + hours * H).toISOString();
  const [count, setCount] = useState(2);
  const [burst, setBurst] = useState(0);
  const [done, setDone] = useState(3);
  const [flash, setFlash] = useState(0);
  const [told, setTold] = useState(false);
  const { stamp, layer } = useStamps();
  const week = weekOf(
    [
      { id: "a", status: "accepted", deadline: iso(-2), completed_at: null },
      { id: "b", status: "accepted", deadline: iso(5), completed_at: null },
      { id: "c", status: "pending_review", deadline: iso(26), completed_at: iso(-1) },
      { id: "d", status: "sent", deadline: iso(74), completed_at: null },
    ],
    new Date(at),
  );
  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-7 px-4 py-6" style={{ background: "var(--bg)" }} data-testid="home-kit">
      <h1 className="font-display text-[20px] font-semibold">Кит дашборда · D-264</h1>

      <Block title="Verdict — слова наверху: приветствие и вердикт; новость на месте вердикта">
        <Verdict
          hello="Добрый день, Ерлан."
          parts={[
            { text: "1 просрочена", tone: "danger" },
            { text: "1 новая задача", tone: "fresh" },
          ]}
          tone="danger"
          rest="1 на доработке"
        />
        <Verdict hello="Продажи · 7 человек" parts={[{ text: "Отдел в порядке", tone: "ok" }]} tone="ok" detail="5 в работе · все в срок" />
        <Verdict hello="Добрый день, Ерлан." />
        <Verdict hello="Добрый день, Ерлан." news={{ id: "n1", text: "Директор вернул «Смета по складу» на доработку", tone: "redo" }} />
      </Block>

      <Block title="DeadlineCard + TimeLeft + Countdown + TimeBar — срок: число с единицами, полоса оставшегося времени тает к сроку; последняя строка карточки (TimeFoot) — когда выдана и «Нужно больше времени»">
        <Rise i={0}>
          <DeadlineCard
            tone="ok"
            icon="clock"
            label="Ближайший срок"
            title="Заказать каски и жилеты на объект"
            href="#"
            deadlineIso={iso(50.2)}
            startIso={iso(-20)}
            dueCaption="ср 14:00"
            startCaption="выдана вчера 15:10"
          />
        </Rise>
        <Rise i={1}>
          <DeadlineCard
            tone="warn"
            icon="flame"
            label="Срок близко"
            title="Смета по складу №2 — добавить доставку"
            href="#"
            deadlineIso={iso(2.24)}
            startIso={iso(-5)}
            dueCaption="сегодня 18:00"
            startCaption="выдана сегодня 10:40"
            loud
            flashKey={flash}
            action={
              <ActionButton size="md" variant="secondary" icon="clockPlus" onClick={() => setFlash((key) => key + 1)}>
                Нужно больше времени
              </ActionButton>
            }
          />
        </Rise>
        <Rise i={2}>
          <DeadlineCard
            tone="danger"
            icon="alarm"
            label="Просрочено"
            title="Акт сверки с «Актобе-Энерго»"
            href="#"
            deadlineIso={iso(-1.59)}
            startIso={iso(-30)}
            dueCaption="сегодня 09:25"
            startCaption="выдана вчера 09:00"
            loud
            late
          />
        </Rise>
        <div className="flex items-end gap-6 px-1">
          <Countdown deadlineIso={iso(0.24)} size={40} />
          <Countdown deadlineIso={iso(27)} size={40} />
        </div>
        <TimeBar startIso={iso(-3)} deadlineIso={iso(1)} tone="warn" height={8} />
        <ToneCard tone="warn" weight="normal" className="p-4">
          <TimeLeft deadlineIso={iso(0.16)} startIso={iso(-2)} tone="warn" dueCaption="сегодня 15:10" loud size={46} barHeight={12} />
          <TimeFoot startCaption="выдана сегодня 13:00" className="mt-2" />
        </ToneCard>
      </Block>

      <Block title="StatTile — плитка с крупным числом (wide — ведущая); нажми «+» — число прокрутится">
        <StatTile wide icon="inbox" value={count} label="Ждут вас" tone="warn" calls hint={count > 0 ? "1 просрочена" : null} onPress={() => setCount((n) => n + 1)} />
        <div className="grid grid-cols-3 gap-3">
          <StatTile icon="work" value={4} label="В работе" tone="ok" href="#" />
          <StatTile icon="review" value={0} label="На проверке" tone="muted" href="#" />
          <StatTile icon="alarm" value={0} label="Просрочено" tone="danger" zero="good" />
        </div>
        <div className="flex gap-2">
          <ActionButton size="md" variant="secondary" block={false} onClick={() => setCount((n) => n + 1)}>
            +1
          </ActionButton>
          <ActionButton size="md" variant="secondary" block={false} onClick={() => setCount((n) => Math.max(0, n - 1))}>
            −1
          </ActionButton>
        </div>
      </Block>

      <Block title="ToneCard + Badge — карточка состояния: loud / normal / quiet">
        {TONES.map((tone) => (
          <ToneCard key={tone} tone={tone} weight={LOUD_TONES.includes(tone) ? "loud" : tone === "muted" ? "quiet" : "normal"} sweep={tone === "fresh"} className="flex items-center gap-3 p-4">
            <Badge icon={SAMPLE[tone]?.icon ?? "review"} tone={tone} ping={tone === "fresh"} look={tone === "muted" ? "hollow" : "solid"} />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold leading-[18px]" style={{ color: "var(--tone)" }}>
                {SAMPLE[tone]?.label}
              </span>
              <span className="block truncate text-[17px] font-semibold leading-[22px]">Проверить счета от «Казхрома»</span>
            </span>
          </ToneCard>
        ))}
      </Block>

      <Block title="CardHead + Quote — шапка карточки работы: одна у поручения и у решения">
        <ToneCard tone="fresh" weight="loud" sweep className="p-4">
          <CardHead icon="inbox" tone="fresh" size="lg" ping kicker={<Kicker>Главное сейчас</Kicker>} label="Ожидает принятия" meta="от директора" title={<p className="mt-1 font-display text-[22px] font-bold leading-[27px] tracking-[-0.02em]">Проверить счета от «Казхрома»</p>} />
        </ToneCard>
        <ToneCard tone="warn" className="p-4">
          <CardHead icon="review" tone="warn" label="На приёмку" meta="Айгуль · делает Стас" title={<p className="font-display text-[17px] font-bold leading-[22px]">Отчёт по продажам за неделю</p>} />
          <Quote tone="warn" className="mt-3">
            «Готово, файл в задаче»
          </Quote>
        </ToneCard>
        <ToneCard tone="muted" weight="quiet" className="p-4">
          <CardHead icon="review" tone="muted" look="hollow" label="На проверке" meta="у директора" title={<p className="truncate font-display text-[17px] font-bold leading-[22px]">Сверить остатки по складу</p>} />
        </ToneCard>
      </Block>

      <Block title="LineRow — строка-кнопка: пути дальше, сигналы, строки в шторке; Receipt — ответ на месте кнопки">
        <ToneCard tone="warn" weight="quiet" className="p-1.5">
          <Kicker tone="warn" className="px-2.5 pb-0.5 pt-2.5">
            Не приняты давно · 1
          </Kicker>
          <LineRow
            icon="inbox"
            tone="warn"
            title="Разослать акты сверки"
            sub="Стас · сегодня 11:20"
            href="#"
            arrow={false}
            aside={
              told ? (
                <Receipt tone="muted">Напомнил</Receipt>
              ) : (
                <ActionButton size="md" variant="secondary" block={false} className="shrink-0 !px-3.5" onClick={() => setTold(true)}>
                  Напомнить
                </ActionButton>
              )
            }
          />
          <LineRow icon="flame" tone="warn" title="Срок завтра" sub="сегодня ещё 1" onPress={() => undefined} arrow tail={<span className="nums text-[26px] font-bold leading-7">3</span>} />
          <LineRow lead={<Ring share={0.4} tone="ok" size={36} stroke={5} />} title="Отчёты за день" sub="сдали 2 из 5 · ждём: Айгуль, Стас" href="#" />
        </ToneCard>
        <LineRow icon="megaphone" look="still" title="Эфир" sub="объявления всем" href="#" />
        <LineRow plate icon="delegate" title="Строка в шторке" sub="срок завтра 15:00" onPress={() => undefined} />
        <Receipt plate tone="ok">
          Принято · в работе
        </Receipt>
      </Block>

      <Block title="ActionButton — xl 60 / lg 52 / md 48; акцент — у одной кнопки экрана, остальные в цвете своей карточки (look: tonal / strong); Burst — маленький праздник поверх">
        <span className="relative block">
          <ActionButton icon="check" onClick={() => setBurst((key) => key + 1)} testId="kit-accept">
            Принял
          </ActionButton>
          <Burst playKey={burst} tone="ok" />
        </span>
        <ActionButton size="lg" icon="checks" testId="kit-stamp" onClick={() => stamp({ icon: "checks", tone: "gold" }, document.querySelector("[data-testid='kit-stamp']"))}>
          Принять — штамп поверх
        </ActionButton>
        <div className="grid grid-cols-2 gap-2">
          <ActionButton size="md" variant="secondary" icon="question">
            Уточнить
          </ActionButton>
          <ActionButton size="md" variant="secondary" icon="clock">
            Не могу
          </ActionButton>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <ActionButton size="lg" icon="check" look="tonal" tone="warn">
            tonal · warn
          </ActionButton>
          <ActionButton size="lg" icon="check" look="tonal" tone="gold">
            tonal · gold
          </ActionButton>
          <ActionButton size="lg" icon="check" look="strong" tone="danger">
            strong · danger
          </ActionButton>
          <ActionButton size="lg" icon="check" look="strong" tone="warn">
            strong · warn
          </ActionButton>
        </div>
      </Block>

      <Block title="DayRing / Ring / Meter — кольцо дня и показатели">
        <div className="flex items-start justify-around">
          <button type="button" onClick={() => setDone((n) => (n >= 5 ? 0 : n + 1))}>
            <DayRing progress={{ done, total: 5, share: done / 5, closed: done >= 5 }} />
          </button>
          <DayRing progress={{ done: 0, total: 0, share: 0, closed: false }} />
          <Ring share={0.62} tone="warn" size={84}>
            <span className="nums text-[22px] font-bold leading-6">62%</span>
          </Ring>
        </div>
        <Meter share={0.375} tone="ok" />
      </Block>

      <Block title="WeekStrip — неделя с точками сроков">
        <ToneCard tone="muted" weight="quiet" className="px-2 py-2">
          <WeekStrip days={week} hrefOf={() => "#"} />
        </ToneCard>
      </Block>

      <Block title="SectionHead — заголовок группы">
        <SectionHead title="Ждут вас" count={count} tone="warn" href="#" link="Все дела" />
        <SectionHead title="В работе" count={4} />
      </Block>

      <Block title="Fold / FoldRow — свёрнутая часть экрана: строка 60 px с числом и намёком, раскрывается на месте; что раскрыто рукой, помнит useOpen">
        <Fold id="kit:work" icon="work" tone="ok" title="В работе" count={count} hint="срок пт 17:00 · Пропуска для проверяющих на пятницу" testId="kit-fold">
          <ToneCard tone="ok" className="p-4">
            <CardHead icon="work" tone="ok" label="Принято · в работе" meta="от Тимура" title={<span className="mt-0.5 block font-display text-[17px] font-bold leading-[22px]">Пропуска для проверяющих на пятницу</span>} />
          </ToneCard>
        </Fold>
        <Fold id="kit:people" icon="people" tone="muted" look="still" title="Люди отдела" count="5 из 8" hint="заняты" defaultOpen={false}>
          <LineRow plate icon="person" title="Айгуль Нурланова" sub="2 в работе" />
        </Fold>
      </Block>

      <Block title={`HomeIcon — ${HOME_ICON_NAMES.length} значков, одна линия`}>
        <div className="grid grid-cols-6 gap-x-2 gap-y-3">
          {HOME_ICON_NAMES.map((name) => (
            <span key={name} className="flex flex-col items-center gap-1 text-text">
              <HomeIcon name={name} size={28} />
              <span className="font-mono text-[9px] leading-3 text-muted">{name}</span>
            </span>
          ))}
        </div>
      </Block>
      {layer}
    </main>
  );
}
