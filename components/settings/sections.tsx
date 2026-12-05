"use client";

import Link from "next/link";
import { useState } from "react";

import { ReportIcon } from "@/components/daily-report/icons";
import { ScenePicker } from "@/components/secretary/ScenePicker";
import { useDraft } from "@/components/settings/draft";
import { BookIcon, ClockIcon, CupIcon, MicIcon, MoonIcon, ParseIcon, StarIcon, SunriseIcon } from "@/components/settings/icons";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { DateField } from "@/components/ui/datetime/DateField";
import { TimeField } from "@/components/ui/datetime/TimeField";
import { Disclosure } from "@/components/ui/Disclosure";
import { PARSER_KIND_LABEL, PARSER_KINDS, REQUIRED_KIND, type ParserKind } from "@/lib/ai/kinds/names";
import { holidayLabel, kzFixedHolidays } from "@/lib/daily-report/holidays";
import { todayYmd, WEEKDAYS_SHORT_RU, type Ymd } from "@/lib/datetime/calendar";
import { quietHoursText } from "@/lib/delivery-window";
import { usePeople } from "@/lib/people/queries";
import { REACTION_CODES, REACTION_GLYPH, REACTION_LABEL } from "@/lib/points/reactions";
import type { CompanySettings } from "@/lib/settings";
// labels and helpers only — lib/settings.ts itself would bring zod into this page (D-126)
import {
  CONFIDENCE_STEPS,
  PARSER_MODEL_LABEL,
  PARSER_MODEL_SHORT,
  PARSER_MODELS,
  stepsWith,
  STT_PROVIDER_LABEL,
  STT_PROVIDER_SHORT,
  STT_PROVIDERS,
  withSecretaryCodes,
} from "@/lib/settings-plain";
import { pluralRu } from "@/lib/tasks/status-text";
import { firstNameOf } from "@/lib/text/normalize";

const FIELD =
  "min-h-[44px] w-full field px-3 text-[16px] leading-[22px] text-text outline-none focus:border-accent";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="text-[14px] font-medium leading-[18px] text-muted">{label}</span>
      {children}
    </label>
  );
}

/**
 * A paid model choice shown as its value only: without the developers' tools (`settings.dev_tools`)
 * the company does not change the speech provider or the parsing model itself — the server keeps them.
 */
function FixedField({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[14px] font-medium leading-[18px] text-muted">{label}</span>
      <span className="flex min-h-[44px] items-center text-[16px] leading-[22px]" data-testid={testId}>
        {value}
      </span>
    </div>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left disabled:opacity-60"
    >
      <span>
        <span className="block text-[16px] leading-[22px]">{label}</span>
        {hint ? <span className="block text-[13px] leading-4 text-muted">{hint}</span> : null}
      </span>
      <span
        aria-hidden
        className="relative h-7 w-12 shrink-0 rounded-full transition-colors duration-[120ms]"
        style={{ background: checked ? "var(--accent)" : "var(--border)" }}
      >
        <span
          className="absolute top-1 h-5 w-5 rounded-full bg-bg transition-transform duration-[120ms]"
          style={{ transform: checked ? "translateX(24px)" : "translateX(4px)" }}
        />
      </span>
    </button>
  );
}

/** A whole number of points: a narrow field at the end of a row; an empty field means 0. */
function PointsInput({ value, onChange, label, max = 1000 }: { value: number; onChange: (v: number) => void; label: string; max?: number }) {
  return (
    <input
      type="number"
      inputMode="numeric"
      min={0}
      max={max}
      aria-label={label}
      value={Number.isFinite(value) ? value : 0}
      onChange={(e) => {
        const next = Math.round(Number(e.target.value));
        onChange(Number.isFinite(next) ? Math.min(Math.max(next, 0), max) : 0);
      }}
      className="nums min-h-[44px] w-[76px] shrink-0 field px-2 text-center text-[16px] leading-[22px] outline-none focus:border-accent"
    />
  );
}

function RuleRow({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="min-w-0">
        <span className="block text-[16px] leading-[22px]">{label}</span>
        {hint ? <span className="block text-[13px] leading-4 text-muted">{hint}</span> : null}
      </span>
      {children}
    </div>
  );
}

/**
 * The actions of one section: they appear only where something was actually changed, so
 * the director saves next to the field instead of hunting for one button under six
 * sections — and a half-edited section never rides along with another one's save.
 */
/** «Сохранить» / «Отменить» under a section's edits; exported for the sections that live in their own file. */
export function SectionActions({ pending, onSave, onReset }: { pending: boolean; onSave: () => void; onReset: () => void }) {
  return (
    <div className="card-in mt-4 flex gap-2">
      <Button block loading={pending} onClick={onSave}>
        Сохранить
      </Button>
      <Button variant="ghost" disabled={pending} onClick={onReset}>
        Отменить
      </Button>
    </div>
  );
}

/** `devTools` — the company has the developers' tools: only then are the providers a choice here. */
export function SttSection({ devTools = false }: { devTools?: boolean }) {
  const { draft, server, update, dirty, save, saving } = useDraft();
  return (
    <Disclosure
      icon={<MicIcon />}
      title="Распознавание речи"
      dirty={dirty.stt}
      summary={`${STT_PROVIDER_SHORT[draft.stt.provider]} · ${draft.stt.language === "auto" ? "смешанная речь" : "только русский"}`}
      hint={
        devTools
          ? "Итог СТТ-гейта: gpt-4o-transcribe без языковой подсказки. Менять — только по данным гейта."
          : "Провайдеров выбирают разработчики по проверке на живых записях."
      }
    >
      <div className="flex flex-col gap-4">
        {devTools ? (
          <SttProviders />
        ) : (
          <>
            <FixedField label="Основной провайдер" value={STT_PROVIDER_LABEL[draft.stt.provider] ?? draft.stt.provider} testId="settings-stt-provider" />
            <FixedField label="Запасной провайдер" value={draft.stt.fallback ? (STT_PROVIDER_LABEL[draft.stt.fallback] ?? draft.stt.fallback) : "Нет"} testId="settings-stt-fallback" />
          </>
        )}
        <Field label="Язык">
          <select className={FIELD} value={draft.stt.language} onChange={(e) => update({ stt: { ...draft.stt, language: e.target.value as "auto" | "ru" } })}>
            <option value="auto">Авто — смешанная русско-казахская речь</option>
            <option value="ru">Только русский</option>
          </select>
        </Field>
      </div>
      {dirty.stt ? (
        <SectionActions pending={saving("stt")} onSave={() => save({ stt: draft.stt })} onReset={() => update({ stt: server.stt })} />
      ) : null}
    </Disclosure>
  );
}

/** The two provider choices, for a company with the developers' tools. */
function SttProviders() {
  const { draft, update } = useDraft();
  return (
    <>
      <Field label="Основной провайдер">
        <select className={FIELD} value={draft.stt.provider} onChange={(e) => update({ stt: { ...draft.stt, provider: e.target.value as CompanySettings["stt"]["provider"] } })}>
          {STT_PROVIDERS.map((p) => (
            <option key={p} value={p}>{STT_PROVIDER_LABEL[p]}</option>
          ))}
        </select>
      </Field>
      <Field label="Запасной провайдер (если основной упал)">
        <select className={FIELD} value={draft.stt.fallback ?? ""} onChange={(e) => update({ stt: { ...draft.stt, fallback: (e.target.value || null) as CompanySettings["stt"]["fallback"] } })}>
          <option value="">Нет</option>
          {STT_PROVIDERS.filter((p) => p !== draft.stt.provider).map((p) => (
            <option key={p} value={p}>{STT_PROVIDER_LABEL[p]}</option>
          ))}
        </select>
      </Field>
    </>
  );
}

/** `devTools` — the company has the developers' tools: only then are the models a choice here. */
export function ParserSection({ devTools = false }: { devTools?: boolean }) {
  const { draft, server, update, dirty, save, saving } = useDraft();
  // `??`: a phone's offline copy (D-127) may hold settings from before the kinds (task 026)
  const kinds: readonly ParserKind[] = draft.parser.kinds ?? PARSER_KINDS;
  const toggleKind = (kind: ParserKind, on: boolean) => {
    const next = new Set(kinds);
    if (on) next.add(kind);
    else next.delete(kind);
    // the fixed order, so switching a kind off and on again is no change
    update({ parser: { ...draft.parser, kinds: PARSER_KINDS.filter((k) => k === REQUIRED_KIND || next.has(k)) } });
  };
  return (
    <Disclosure
      icon={<ParseIcon />}
      title="Разбор поручений"
      dirty={dirty.parser}
      summary={`${PARSER_MODEL_SHORT[draft.parser.model] ?? draft.parser.model} · ${
        draft.parser.escalate ? "с перепроверкой" : "без перепроверки"
      }`}
      hint="Модель читает транскрипт и раскладывает его на задачи, объявления и очки."
    >
      <div className="flex flex-col gap-4">
        {devTools ? (
          <Field label="Основная модель">
            <select className={FIELD} value={draft.parser.model} onChange={(e) => update({ parser: { ...draft.parser, model: e.target.value } })}>
              {PARSER_MODELS.map((m) => (
                <option key={m} value={m}>{PARSER_MODEL_LABEL[m] ?? m}</option>
              ))}
            </select>
          </Field>
        ) : (
          <FixedField label="Основная модель" value={PARSER_MODEL_LABEL[draft.parser.model] ?? draft.parser.model} testId="settings-parser-model" />
        )}
        {devTools ? (
          <Toggle
            label="Перепроверять сильной моделью"
            hint="Длинные монологи и сомнительные исполнители уходят на вторую модель"
            checked={draft.parser.escalate}
            onChange={(v) => update({ parser: { ...draft.parser, escalate: v } })}
          />
        ) : (
          <FixedField label="Перепроверять сильной моделью" value={draft.parser.escalate ? "Да" : "Нет"} testId="settings-parser-escalate" />
        )}
        {draft.parser.escalate ? (
          devTools ? (
            <Field label="Модель для перепроверки">
              <select className={FIELD} value={draft.parser.escalation_model} onChange={(e) => update({ parser: { ...draft.parser, escalation_model: e.target.value } })}>
                {PARSER_MODELS.map((m) => (
                  <option key={m} value={m}>{PARSER_MODEL_LABEL[m] ?? m}</option>
                ))}
              </select>
            </Field>
          ) : (
            <FixedField label="Модель для перепроверки" value={PARSER_MODEL_LABEL[draft.parser.escalation_model] ?? draft.parser.escalation_model} testId="settings-parser-escalation" />
          )
        ) : null}
        <div className="flex flex-col" data-testid="settings-parser-kinds">
          <span className="text-[14px] font-medium leading-[18px] text-muted">Что модель различает</span>
          <span className="mt-1 text-[13px] leading-4 text-muted">Выключенного вида модель не знает: ни правил, ни примеров.</span>
          {PARSER_KINDS.map((kind) => (
            <Toggle
              key={kind}
              label={PARSER_KIND_LABEL[kind]}
              hint={kind === REQUIRED_KIND ? "Всегда включены" : undefined}
              checked={kind === REQUIRED_KIND || kinds.includes(kind)}
              disabled={kind === REQUIRED_KIND}
              onChange={(on) => toggleKind(kind, on)}
            />
          ))}
        </div>
        {/* the rules are saved only after a corpus run — that lives in the lab (D-138) */}
        <Link href="/lab?tab=parser" data-testid="settings-parser-rules" className="flex min-h-[44px] items-center justify-between gap-3">
          <span className="min-w-0">
            <span className="block text-[16px] leading-[22px]">Правила компании</span>
            <span className="block text-[13px] leading-4 text-muted">
              {/* `?.`: a phone's offline copy (D-127) may hold settings from a build before D-138 */}
              {server.parser_rules?.versions[0]?.text ? `Версия ${server.parser_rules.versions[0].version}` : "Своих нет"} · промпт, песочница и проверка — в Лаборатории
            </span>
          </span>
          <span aria-hidden className="text-[18px] text-muted">›</span>
        </Link>
      </div>
      {dirty.parser ? (
        <SectionActions pending={saving("parser")} onSave={() => save({ parser: draft.parser })} onReset={() => update({ parser: server.parser })} />
      ) : null}
    </Disclosure>
  );
}

/**
 * «Словарь» has a page of its own (D-111): the names people are called by and the words
 * the recogniser has to spell, with instructions. Here — the header of a section that
 * leads there, so the tab keeps one rhythm of cards.
 */
export function DictionarySection() {
  const { server } = useDraft();
  const people = usePeople();
  const names = (people.data ?? [])
    .filter((p) => p.is_active && p.role !== "tv")
    .reduce((sum, p) => sum + p.aliases.length, 0);
  const words = server.vocabulary.length;
  return (
    <Link
      href="/settings/dictionary"
      data-testid="settings-dictionary"
      className="card flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-[120ms] active:bg-surface-2"
    >
      <span
        aria-hidden
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]"
        style={{ background: "color-mix(in srgb, var(--accent) 15%, transparent)", color: "var(--accent)" }}
      >
        <BookIcon />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[17px] font-semibold leading-[22px] tracking-[-0.01em]">Словарь</span>
        <span className="mt-0.5 block truncate text-[13px] leading-4 text-muted">
          {people.data ? `${names} ${pluralRu(names, ["имя", "имени", "имён"])} · ` : "имена · "}
          {words ? `${words} ${pluralRu(words, ["слово", "слова", "слов"])}` : "слов нет"}
        </span>
      </span>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="shrink-0 text-muted">
        <polyline points="6,3.5 10.5,8 6,12.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
  );
}

/** The fixed keys of «Слова о сроках» (task 026), in the order the server keeps them. */
const CONVENTION_LABEL: Record<string, string> = {
  morning: "Утро",
  before_lunch: "До обеда",
  lunch: "Обед",
  after_lunch: "После обеда",
  evening: "Вечер",
  end_of_day: "Конец дня",
  end_of_week: "Конец недели — пятница",
  this_week: "На неделе — пятница",
  day_default: "День без времени",
  weekday_default: "День недели без времени",
};

export function ConventionsSection() {
  const { draft, server, update, conventions, dirty, save, saving } = useDraft();
  const updateConvention = (index: number, patch: Partial<CompanySettings["conventions"][number]>) =>
    update({ conventions: draft.conventions.map((row, i) => (i === index ? { ...row, ...patch } : row)) });
  return (
    <Disclosure
      icon={<ClockIcon />}
      title="Слова о сроках"
      dirty={dirty.conventions}
      summary={`${conventions.length} ${pluralRu(conventions.length, ["правило", "правила", "правил"])}`}
      hint="Что значит «до обеда» или «к вечеру» именно у вас. Слова читает модель, время ставит система. Уверенность ниже 0.8 — срок придёт на проверку жёлтым."
    >
      <div className="flex flex-col gap-4">
        {draft.conventions.map((row, index) => {
          // a phone's offline copy (D-127) may hold rows from before the keys
          const label = CONVENTION_LABEL[row.key] ?? row.phrase;
          const steps = stepsWith(CONFIDENCE_STEPS, row.confidence);
          return (
            <div key={row.key ?? index} className="flex flex-col gap-2">
              <span className="text-[14px] font-medium leading-[18px] text-muted">{label}</span>
              <input
                className={FIELD}
                aria-label={`${label}: как говорите`}
                placeholder="как говорите, через «/»"
                value={row.phrase}
                onChange={(e) => updateConvention(index, { phrase: e.target.value })}
              />
              <div className="grid grid-cols-2 gap-2">
                <TimeField label={`${label}: время`} value={row.time ?? null} onChange={(time) => updateConvention(index, { time })} />
                <select
                  className={FIELD}
                  aria-label={`${label}: уверенность`}
                  value={String(row.confidence)}
                  onChange={(e) => updateConvention(index, { confidence: Number(e.target.value) })}
                >
                  {steps.map((step) => (
                    <option key={step} value={String(step)}>
                      {step < 0.8 ? `${step} · проверить` : `${step} · уверенно`}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>
      {dirty.conventions ? (
        <SectionActions
          pending={saving("conventions")}
          onSave={() => save({ conventions })}
          onReset={() => update({ conventions: server.conventions })}
        />
      ) : null}
    </Disclosure>
  );
}

export function SecretarySection() {
  const { draft, server, update, dirty, save, saving } = useDraft();
  // the catalogue matters only where somebody answers it: no active secretary — no module (D-79 §4)
  const people = usePeople();
  const secretaries = (people.data ?? []).filter((p) => p.role === "secretary" && p.is_active);
  const updateAction = (index: number, patch: Partial<CompanySettings["secretary"]["actions"][number]>) =>
    update({
      secretary: {
        ...draft.secretary,
        actions: draft.secretary.actions.map((row, i) => (i === index ? { ...row, ...patch } : row)),
      },
    });
  return (
    <Disclosure
      icon={<CupIcon />}
      title="Секретарь"
      dirty={dirty.secretary}
      summary={
        secretaries.length
          ? `${secretaries.map((p) => firstNameOf(p.full_name)).join(", ")} · ${draft.secretary.actions.length} ${pluralRu(draft.secretary.actions.length, ["кнопка", "кнопки", "кнопок"])}`
          : "роль никому не назначена"
      }
      hint="Кнопки, которыми директор зовёт секретаря. Заявка — не задача: без срока, без приёмки, живёт минуты."
    >
      <div className="flex flex-col gap-4">
        <p className="text-[13px] leading-4 text-muted">
          {secretaries.length ? (
            <>
              Сейчас это {secretaries.map((p) => firstNameOf(p.full_name)).join(", ")}. Роль меняется в{" "}
              <Link href="/people" className="underline">
                карточке человека
              </Link>
              .
            </>
          ) : (
            <>
              Назначьте роль «Секретарь» в{" "}
              <Link href="/people" className="underline">
                карточке человека
              </Link>{" "}
              — тогда на Пульсе появится секретарь за столом.
            </>
          )}
        </p>
        <div className="flex flex-col gap-3">
          {draft.secretary.actions.map((row, index) => (
            // the button, and what the secretary's face plays for it (D-97)
            <div key={index} className="flex flex-col gap-1.5">
              <div className="grid grid-cols-[56px_1fr_44px] gap-2">
                <input
                  className={`${FIELD} px-0 text-center`}
                  aria-label="Значок"
                  maxLength={4}
                  placeholder="☕"
                  value={row.icon}
                  onChange={(e) => updateAction(index, { icon: e.target.value })}
                />
                <input
                  className={FIELD}
                  aria-label="Надпись"
                  placeholder="Кофе"
                  value={row.label}
                  onChange={(e) => updateAction(index, { label: e.target.value })}
                />
                <button
                  type="button"
                  aria-label="Убрать действие"
                  className="min-h-[44px] min-w-[44px] text-[20px] leading-none text-muted"
                  onClick={() =>
                    update({
                      secretary: {
                        ...draft.secretary,
                        actions: draft.secretary.actions.filter((_, i) => i !== index),
                      },
                    })
                  }
                >
                  ×
                </button>
              </div>
              <ScenePicker action={row} className={FIELD} onChange={(scene) => updateAction(index, { scene })} />
            </div>
          ))}
        </div>
        <Button
          variant="secondary"
          block
          disabled={draft.secretary.actions.length >= 12}
          onClick={() =>
            update({
              secretary: {
                ...draft.secretary,
                // the code is filled on save: the director names the button, not its id
                actions: [...draft.secretary.actions, { code: "", label: "", icon: "", synonyms: [] }],
              },
            })
          }
        >
          Добавить действие
        </Button>
        <Field label="Телефон охраны — для кнопки «Позвонить охране»">
          <input
            type="tel"
            inputMode="tel"
            className={FIELD}
            placeholder="+7 700 000 00 00"
            value={draft.secretary.security_phone}
            onChange={(e) => update({ secretary: { ...draft.secretary, security_phone: e.target.value } })}
          />
        </Field>
        <Field label="Повторить пуш через, минут">
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={60}
            className={FIELD}
            value={draft.secretary.escalate_after_min}
            onChange={(e) =>
              update({
                secretary: {
                  ...draft.secretary,
                  escalate_after_min: Math.min(60, Math.max(1, Number(e.target.value) || 1)),
                },
              })
            }
          />
        </Field>
      </div>
      {dirty.secretary ? (
        <SectionActions
          pending={saving("secretary")}
          onSave={() =>
            save({
              secretary: {
                escalate_after_min: draft.secretary.escalate_after_min,
                security_phone: draft.secretary.security_phone.trim(),
                // an empty row is scratch space; a new row gets its code here, once and for good
                actions: withSecretaryCodes(draft.secretary.actions),
              },
            })
          }
          onReset={() => update({ secretary: server.secretary })}
        />
      ) : null}
    </Disclosure>
  );
}

export function PointsSection() {
  const { draft, server, update, dirty, save, saving } = useDraft();
  const rules = draft.points_rules;
  const setRules = (patch: Partial<CompanySettings["points_rules"]>) => update({ points_rules: { ...rules, ...patch } });
  const setPrice = (code: (typeof REACTION_CODES)[number], value: number) =>
    setRules({ reactions: { ...rules.reactions, [code]: value } });
  return (
    <Disclosure
      icon={<StarIcon />}
      title="Очки и рейтинг"
      dirty={dirty.points}
      summary={
        draft.points_enabled
          ? `включены · ${draft.rating_mode === "top5" ? "топ-5 всем" : "полный список всем"}`
          : "выключены"
      }
      hint="Очки начисляются сами за задачи и реакции, директор добавляет свои. Тратятся в магазине."
    >
      <div className="flex flex-col gap-4">
        <Toggle
          label="Очки включены"
          hint="Директор начисляет очки голосом и с экрана рейтинга"
          checked={draft.points_enabled}
          onChange={(v) => update({ points_enabled: v })}
        />
        {draft.points_enabled ? (
          <>
            <Field label="Кто видит рейтинг целиком">
              <select className={FIELD} value={draft.rating_mode} onChange={(e) => update({ rating_mode: e.target.value as "top5" | "full" })}>
                <option value="top5">Топ-5 всем, полный список — директору</option>
                <option value="full">Полный список всем</option>
              </select>
            </Field>

            {/* D-133 (D-13, D-28): what the work earns by itself */}
            <div className="flex flex-col gap-3" data-testid="points-rules">
              <p className="text-[14px] font-medium leading-[18px] text-muted">Сами за задачу</p>
              <RuleRow label="Принял быстро" hint={`нажал «Принял» в первые ${rules.quick_accept_min} мин после пуша`}>
                <PointsInput label="Очков за быстрое «Принял»" value={rules.quick_accept} onChange={(v) => setRules({ quick_accept: v })} />
              </RuleRow>
              <RuleRow label="Быстро — это, минут">
                <PointsInput label="Минут на «Принял»" value={rules.quick_accept_min} max={240} onChange={(v) => setRules({ quick_accept_min: Math.max(v, 1) })} />
              </RuleRow>
              <RuleRow label="Сдал в срок" hint="очки приходят, когда директор принял">
                <PointsInput label="Очков за сдачу в срок" value={rules.on_time} onChange={(v) => setRules({ on_time: v })} />
              </RuleRow>
              <RuleRow label="Сдал досрочно" hint="в первой половине срока — вместо «в срок»">
                <PointsInput label="Очков за досрочную сдачу" value={rules.early} onChange={(v) => setRules({ early: v })} />
              </RuleRow>
              <Toggle
                label="Штраф за просрочку"
                hint="Не снимается с тех, кто в отпуске или на больничном. Сотрудник может оспорить"
                checked={rules.late_on}
                onChange={(v) => setRules({ late_on: v })}
              />
              {rules.late_on ? (
                <RuleRow label="Снять за сдачу после срока">
                  <PointsInput label="Очков штрафа" value={rules.late} onChange={(v) => setRules({ late: v })} />
                </RuleRow>
              ) : null}
            </div>

            {/* D-152: the daily report pays and fines by itself — on working days only */}
            <div className="flex flex-col gap-3" data-testid="report-rules">
              <p className="text-[14px] font-medium leading-[18px] text-muted">За отчёт за день</p>
              <RuleRow label="+ за сданный" hint="первая сдача за рабочий день">
                <PointsInput label="Очков за сданный отчёт" value={rules.daily_report} onChange={(v) => setRules({ daily_report: v })} />
              </RuleRow>
              <RuleRow label="− за несданный" hint="утром за прошедший день, тем, кто уже сдал хотя бы один отчёт; не в отпуске и не на больничном, можно оспорить">
                <PointsInput label="Очков штрафа за несданный отчёт" value={rules.daily_report_missed} onChange={(v) => setRules({ daily_report_missed: v })} />
              </RuleRow>
            </div>

            {/* D-133 (И-68): a reaction of the director to a task pays its price */}
            <div className="flex flex-col gap-2" data-testid="reaction-prices">
              <p className="text-[14px] font-medium leading-[18px] text-muted">Реакция директора на задачу</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                {REACTION_CODES.map((code) => (
                  <label key={code} className="flex items-center justify-between gap-2">
                    {/* the face says what it is; the name is for the screen reader */}
                    <span aria-hidden className="text-[24px] leading-7">
                      {REACTION_GLYPH[code]}
                    </span>
                    <PointsInput label={`Очков за ${REACTION_LABEL[code]}`} value={rules.reactions[code]} max={100000} onChange={(v) => setPrice(code, v)} />
                  </label>
                ))}
              </div>
              <p className="text-[13px] leading-4 text-muted">0 — реакция без очков. Сменил реакцию — разница доплачивается или списывается</p>
            </div>

            {/* D-133 (И-46): which good news the team sees on Эфир */}
            <div className="flex flex-col gap-1">
              <p className="text-[14px] font-medium leading-[18px] text-muted">В Эфир — всей команде</p>
              <Toggle
                label="Выдача наград"
                hint="«Айгуль — Брендовая куртка» после «Выдал»"
                checked={draft.ether_events.merch}
                onChange={(v) => update({ ether_events: { ...draft.ether_events, merch: v } })}
              />
              <Toggle
                label="Похвала директора"
                hint="При «Поощрить» можно снять галочку. Минусы в Эфир не попадают никогда"
                checked={draft.ether_events.praise}
                onChange={(v) => update({ ether_events: { ...draft.ether_events, praise: v } })}
              />
            </div>
          </>
        ) : null}
      </div>
      {dirty.points ? (
        <SectionActions
          pending={saving("points_enabled")}
          onSave={() =>
            save({
              points_enabled: draft.points_enabled,
              rating_mode: draft.rating_mode,
              points_rules: draft.points_rules,
              ether_events: draft.ether_events,
            })
          }
          onReset={() =>
            update({
              points_enabled: server.points_enabled,
              rating_mode: server.rating_mode,
              points_rules: server.points_rules,
              ether_events: server.ether_events,
            })
          }
        />
      ) : null}
    </Disclosure>
  );
}

/**
 * The faces: whether they dress for the holidays (D-119), and whether the employee's face worries
 * over their own work — the telegraph of D-45 (D-133, В-5).
 */
export function MascotSection() {
  const { draft, server, update, dirty, save, saving } = useDraft();
  return (
    <Disclosure
      icon={<StarIcon />}
      title="Маскот"
      dirty={dirty.mascot}
      summary={[draft.mascot_seasons ? "наряды" : "без нарядов", draft.mascot_telegraph ? "переживает за дела" : "всегда спокоен"].join(" · ")}
      hint="Новый год — колпак с 20 декабря по 7 января, Наурыз — тюльпан 20–23 марта"
    >
      <div className="flex flex-col gap-3">
        <Toggle
          label="Праздничные наряды"
          hint="Лица директора, сотрудников, секретаря и экрана в кабинете"
          checked={draft.mascot_seasons}
          onChange={(v) => update({ mascot_seasons: v })}
        />
        <Toggle
          label="Лицо сотрудника переживает за дела"
          hint="Зовёт, пока ждёт «Принял», волнуется у срока, ждёт ответа на слово директора. Выключите — лицо спокойно, сценки и сны остаются"
          checked={draft.mascot_telegraph}
          onChange={(v) => update({ mascot_telegraph: v })}
        />
      </div>
      {dirty.mascot ? (
        <SectionActions
          pending={saving("mascot_seasons")}
          onSave={() => save({ mascot_seasons: draft.mascot_seasons, mascot_telegraph: draft.mascot_telegraph })}
          onReset={() => update({ mascot_seasons: server.mascot_seasons, mascot_telegraph: server.mascot_telegraph })}
        />
      ) : null}
    </Disclosure>
  );
}

export function WindowSection() {
  const { draft, server, update, dirty, save, saving } = useDraft();
  return (
    <Disclosure
      icon={<MoonIcon />}
      title="Тихие часы"
      dirty={dirty.window}
      summary={quietHoursText(draft.delivery_window)}
      hint="Вне окна задачи ждут утра, если не нажать «отправить сейчас»."
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="С">
          <TimeField label="Доставка с" value={draft.delivery_window.from} onChange={(from) => update({ delivery_window: { ...draft.delivery_window, from } })} />
        </Field>
        <Field label="До">
          <TimeField label="Доставка до" value={draft.delivery_window.to} onChange={(to) => update({ delivery_window: { ...draft.delivery_window, to } })} />
        </Field>
      </div>
      {dirty.window ? (
        <SectionActions
          pending={saving("delivery_window")}
          onSave={() => save({ delivery_window: draft.delivery_window })}
          onReset={() => update({ delivery_window: server.delivery_window })}
        />
      ) : null}
    </Disclosure>
  );
}

const WEEKDAYS: { day: number; label: string }[] = WEEKDAYS_SHORT_RU.map((label, index) => ({ day: index + 1, label }));

/** «пн–пт», «пн–сб», «пн, ср, пт»: a run of days said as a range. */
function workdaysText(days: readonly number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  const label = (day: number) => WEEKDAYS[day - 1]?.label ?? "";
  const run = sorted.every((day, i) => i === 0 || day === sorted[i - 1] + 1);
  if (sorted.length >= 3 && run) return `${label(sorted[0])}–${label(sorted[sorted.length - 1])}`;
  return sorted.map(label).join(", ");
}

/**
 * The company's holidays (D-155 §7): no report is due on them — no +1, no reminder, no fine. Only
 * the days from today on are chips with «×»; the past ones stay in the list (the director's
 * «Период» counts past days by them) and are only counted. «+ Праздники Казахстана» adds the
 * fixed-date ones of this year — from 1 November of the next one too — without repeats.
 */
function HolidaysField({ days, onChange }: { days: readonly Ymd[]; onChange: (days: Ymd[]) => void }) {
  const [picked, setPicked] = useState<Ymd | null>(null);
  const today = todayYmd();
  const year = Number(today.slice(0, 4));
  const years = today.slice(5) >= "11-01" ? [year, year + 1] : [year];
  const upcoming = days.filter((day) => day >= today);
  const past = days.length - upcoming.length;
  const add = (more: readonly Ymd[]) => onChange([...new Set([...days, ...more])].sort());

  return (
    <div className="flex flex-col gap-2" data-testid="report-holidays">
      <p className="text-[14px] font-medium leading-[18px] text-muted">Праздники</p>
      {upcoming.length ? (
        <div className="flex flex-wrap gap-1.5">
          {upcoming.map((day) => {
            const label = holidayLabel(day, year);
            return (
              <Chip key={day} interactive={false} className="!pr-1">
                {label}
                <button
                  type="button"
                  aria-label={`Убрать праздник ${label}`}
                  onClick={() => onChange(days.filter((d) => d !== day))}
                  className="-my-1 flex h-7 w-7 items-center justify-center rounded-full text-[15px] leading-none text-muted active:scale-[0.92]"
                >
                  ×
                </button>
              </Chip>
            );
          })}
        </div>
      ) : null}
      {past ? <p className="text-[13px] leading-4 text-muted">и ещё {past} {pluralRu(past, ["прошедшая", "прошедшие", "прошедших"])}</p> : null}
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <DateField value={picked} onChange={setPicked} min={today} label="Дата праздника" placeholder="Выбрать дату" />
        </div>
        <Button
          variant="secondary"
          disabled={!picked}
          onClick={() => {
            if (!picked) return;
            add([picked]);
            setPicked(null);
          }}
        >
          Добавить
        </Button>
      </div>
      <div className="flex flex-wrap gap-x-2">
        {years.map((y) => {
          const kz = kzFixedHolidays(y);
          return (
            <Button key={y} variant="ghost" size="sm" className="!px-0" disabled={kz.every((day) => days.includes(day))} onClick={() => add(kz)}>
              + Праздники Казахстана {y}
            </Button>
          );
        })}
      </div>
      <p className="text-[13px] leading-4 text-muted">Курбан айт и переносы выходных добавьте сами</p>
    </div>
  );
}

/**
 * The daily report (D-152): on or off, which days are working ones (only they pay +1 and fine a
 * missing report), the company's holidays (D-155 §7), when the day starts (the form's «Пришёл»),
 * when the reminder goes and from when Лента asks for the report (D-167). Turning it on starts the
 * fines from today — the server does that;
 * the points live with the other rules. `started_on` and `checked_on` are the server's: never
 * shown, never sent.
 */
export function DailyReportSection() {
  const { draft, server, update, dirty, save, saving } = useDraft();
  const report = draft.daily_report;
  const set = (patch: Partial<CompanySettings["daily_report"]>) => update({ daily_report: { ...report, ...patch } });
  const toggleDay = (day: number) => {
    const has = report.workdays.includes(day);
    // a week without a working day would be a module that is on and never asks
    if (has && report.workdays.length === 1) return;
    set({ workdays: has ? report.workdays.filter((d) => d !== day) : [...report.workdays, day].sort((a, b) => a - b) });
  };
  const rules = draft.points_rules;
  return (
    <Disclosure
      icon={<ReportIcon />}
      title="Ежедневный отчёт"
      dirty={dirty.daily_report}
      summary={report.enabled ? `${workdaysText(report.workdays)} · напомню в ${report.remind_at}` : "выключен"}
      hint="В конце дня сотрудник пишет, когда пришёл и ушёл и чем занимался; задачи дня попадают в отчёт сами. Читать — в «Отчёты»."
    >
      <div className="flex flex-col gap-4">
        <Toggle
          label="Отчёты включены"
          hint={
            server.daily_report.enabled
              ? "Выключите — ни напоминаний, ни очков, ни штрафов"
              : "Штрафы начнутся с сегодняшнего дня, не задним числом; штрафуем только тех, кто уже сдал хотя бы один отчёт"
          }
          checked={report.enabled}
          onChange={(v) => set({ enabled: v })}
        />
        {report.enabled ? (
          <>
            <div className="flex flex-col gap-2">
              <p className="text-[14px] font-medium leading-[18px] text-muted">Рабочие дни</p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Рабочие дни">
                {WEEKDAYS.map(({ day, label }) => {
                  const on = report.workdays.includes(day);
                  return (
                    <Chip key={day} tone={on ? "accent" : "neutral"} aria-pressed={on} onClick={() => toggleDay(day)} className="min-w-[42px] justify-center">
                      {label}
                    </Chip>
                  );
                })}
              </div>
              <p className="text-[13px] leading-4 text-muted">В другие дни отчёт сдать можно — без очков и без штрафа</p>
            </div>
            <HolidaysField days={report.holidays} onChange={(holidays) => set({ holidays })} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="День начинается">
                <TimeField label="День начинается в" value={report.work_start} step={15} onChange={(work_start) => set({ work_start })} />
              </Field>
              <Field label="Напомнить в">
                <TimeField label="Напомнить про отчёт в" value={report.remind_at} step={15} onChange={(remind_at) => set({ remind_at })} />
              </Field>
              <Field label="Пульс просит с">
                <TimeField label="Пульс просит отчёт с" value={report.ask_from} step={15} onChange={(ask_from) => set({ ask_from })} />
              </Field>
              <p className="self-end pb-1 text-[13px] leading-4 text-muted">С этого часа Пульс сотрудника просит сдать отчёт; пуш — в «Напомнить в»</p>
            </div>
            <p className="text-[13px] leading-[18px] text-muted">
              {draft.points_enabled
                ? `Очки: +${rules.daily_report} за сданный, −${rules.daily_report_missed} за несданный — штрафуем только тех, кто уже сдал хотя бы один отчёт. Цифры — в «Очки и рейтинг».`
                : "Очки выключены: отчёты без +1 и без штрафа."}
            </p>
          </>
        ) : null}
      </div>
      {dirty.daily_report ? (
        <SectionActions
          pending={saving("daily_report")}
          onSave={() =>
            save({
              daily_report: {
                enabled: report.enabled,
                workdays: report.workdays,
                holidays: report.holidays,
                work_start: report.work_start,
                remind_at: report.remind_at,
                ask_from: report.ask_from,
              },
            })
          }
          onReset={() => update({ daily_report: server.daily_report })}
        />
      ) : null}
    </Disclosure>
  );
}

/**
 * The employee's morning brief (D-191): one push as the delivery window opens on a working day —
 * the person's tasks for today and meetings, a tap opens Лента. On or off for the whole company;
 * the time is the window's start, the days are the daily report's working days.
 */
export function MorningBriefSection() {
  const { draft, server, update, dirty, save, saving } = useDraft();
  const on = draft.morning_brief.enabled;
  return (
    <Disclosure
      icon={<SunriseIcon />}
      title="Утренняя сводка"
      dirty={dirty.morning_brief}
      summary={on ? `в ${draft.delivery_window.from}, в рабочие дни` : "выключена"}
      hint="Каждому — его дела на сегодня и встречи одним пушем; нажал — открылся Пульс."
    >
      <Toggle
        label="Утренняя сводка сотрудникам"
        hint="В начале окна доставки; пустой день — без пуша"
        checked={on}
        onChange={(enabled) => update({ morning_brief: { enabled } })}
      />
      {dirty.morning_brief ? (
        <SectionActions
          pending={saving("morning_brief")}
          onSave={() => save({ morning_brief: { enabled: draft.morning_brief.enabled } })}
          onReset={() => update({ morning_brief: server.morning_brief })}
        />
      ) : null}
    </Disclosure>
  );
}
