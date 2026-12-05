import { normalizeKinds } from "@/lib/ai/kinds/names";
import type { CompanySettings, SecretaryAction } from "@/lib/settings";

/**
 * The plain part of company settings: the lists, the labels, the button-code helpers and the
 * phone's reading of a settings row (`plainCompanySettings`), with no zod in them. A client page
 * imports them from here — importing lib/settings.ts brought all of zod, locales included, into its
 * bundle (D-126). lib/settings.ts re-exports the helpers; the server validates with its schema.
 */

export const STT_PROVIDERS = ["openai", "whisper1", "deepgram", "elevenlabs"] as const;
export type SttProviderKey = (typeof STT_PROVIDERS)[number];

/** DeepSeek ids are the lab's A/B against Haiku (D-63); the default stays Claude. */
export const PARSER_MODELS = ["claude-haiku-4-5", "claude-sonnet-5", "deepseek-chat", "deepseek-reasoner"] as const;

const TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
  ә: "a", ғ: "g", қ: "k", ң: "n", ө: "o", ұ: "u", ү: "u", һ: "h", і: "i",
};

/**
 * The code of a catalogue button is the director's label in latin letters — it never
 * changes afterwards, because an errand keeps it forever while the label may be
 * renamed (D-79 §4). A label with nothing to transliterate falls back to action_N.
 */
export function secretaryActionCode(label: string, taken: readonly string[] = []): string {
  const base =
    label
      .toLowerCase()
      .split("")
      .map((ch) => TRANSLIT[ch] ?? (/[a-z0-9]/.test(ch) ? ch : " "))
      .join("")
      .trim()
      .replace(/\s+/g, "_")
      .slice(0, 32) || `action_${taken.length + 1}`;
  let code = base;
  for (let n = 2; taken.includes(code); n += 1) code = `${base}_${n}`.slice(0, 32);
  return code;
}

/**
 * What the form sends: empty rows are the editor's scratch space, and a row the
 * director just added gets its code here, once.
 */
export function withSecretaryCodes<T extends { code: string; label: string }>(actions: readonly T[]): T[] {
  const result: T[] = [];
  for (const action of actions) {
    const label = action.label.trim();
    if (!label) continue;
    const code = action.code.trim() || secretaryActionCode(label, result.map((a) => a.code));
    result.push({ ...action, label, code });
  }
  return result;
}

export const STT_PROVIDER_LABEL: Record<SttProviderKey, string> = {
  openai: "OpenAI gpt-4o-transcribe (основной по гейту)",
  whisper1: "OpenAI whisper-1 (контроль)",
  deepgram: "Deepgram nova-3",
  elevenlabs: "ElevenLabs Scribe v2 — запасной (D-53)",
};

/** One-line names for summaries and chips — the long labels above belong in a <select>. */
export const STT_PROVIDER_SHORT: Record<SttProviderKey, string> = {
  openai: "gpt-4o-transcribe",
  whisper1: "whisper-1",
  deepgram: "Deepgram nova-3",
  elevenlabs: "ElevenLabs Scribe v2",
};

export const PARSER_MODEL_SHORT: Record<string, string> = {
  "claude-haiku-4-5": "Claude Haiku 4.5",
  "claude-sonnet-5": "Claude Sonnet 5",
  "deepseek-chat": "DeepSeek V3",
  "deepseek-reasoner": "DeepSeek R1",
};

export const PARSER_MODEL_LABEL: Record<string, string> = {
  "claude-haiku-4-5": "Claude Haiku 4.5 — быстрый, ~2.8 с",
  "claude-sonnet-5": "Claude Sonnet 5 — точнее, ~6 с",
  "deepseek-chat": "DeepSeek V3 (chat) — без рассуждений, лаборатория",
  "deepseek-reasoner": "DeepSeek R1 (reasoner) — с рассуждениями, медленно, лаборатория",
};

/* ---- the choices of the settings screens, the phone's and the desk's alike ------------------------ */

/** «Слова о сроках»: how sure a deadline is. Below 0.8 the deadline is a yellow chip on the confirmation. */
export const CONFIDENCE_STEPS: readonly number[] = [0.5, 0.6, 0.7, 0.8, 0.9, 1];

/** How long a voice recording is kept (D-155 §3), in days: after what it belongs to is closed, and with nothing come of it. */
export const RETENTION_CLOSED_STEPS: readonly number[] = [30, 90, 180, 365];
export const RETENTION_ORPHAN_STEPS: readonly number[] = [7, 30, 90];
/** The terms a company has until it sets its own — the schema's defaults (lib/settings.ts) and the sweep's. */
export const RETENTION_DEFAULTS = { closed_days: 90, orphan_days: 30 };

/** The steps of a choice and the value set now: a value set some other way (SQL, an older screen) is its own choice, never «none chosen». */
export function stepsWith(steps: readonly number[], value: number): number[] {
  return [...new Set([...steps, value])].sort((a, b) => a - b);
}

/* ---- the phone's reading of a settings row, without zod ------------------------------------------- */

/** The window the pushes go in until a company sets its own — the schema's defaults (lib/settings.ts). */
export const DELIVERY_WINDOW_DEFAULTS = { from: "08:00", to: "21:00" } as const;

/** The secretary's buttons a company starts with; lib/settings.ts takes its `DEFAULT_SECRETARY_ACTIONS` from here. */
export const PLAIN_SECRETARY_ACTIONS: SecretaryAction[] = [
  { code: "coffee", label: "Кофе", icon: "☕", synonyms: ["кофе", "кофейку"] },
  { code: "tea", label: "Чай", icon: "🍵", synonyms: ["чай", "чайку"] },
  { code: "dnd", label: "Не беспокоить", icon: "🔕", synonyms: ["не беспокоить", "никого не пускай", "никого не пускать"] },
  { code: "guest", label: "Пригласи гостя", icon: "🤝", synonyms: ["пригласи гостя", "гостя в кабинет", "пусть гость заходит", "пусть заходит"] },
  { code: "security", label: "Охрана", icon: "🚨", synonyms: ["охрана", "охрану", "вызови охрану", "вызвать охрану"] },
  { code: "doctor", label: "Врач", icon: "🩺", synonyms: ["врач", "врача", "доктор"] },
  { code: "come", label: "Зайди ко мне", icon: "🚪", synonyms: ["зайди", "зайди ко мне", "подойди"] },
];

type Convention = CompanySettings["conventions"][number];

/** The schema's `CONVENTION_KEYS` order with each key's default row (lib/ai/conventions.ts). */
const PLAIN_CONVENTIONS: Convention[] = [
  { key: "morning", phrase: "утром / с утра", time: "09:00", day: "same", confidence: 0.7 },
  { key: "before_lunch", phrase: "до обеда", time: "13:00", day: "same", confidence: 0.7 },
  { key: "lunch", phrase: "к обеду", time: "12:30", day: "same", confidence: 0.7 },
  { key: "after_lunch", phrase: "после обеда", time: "14:00", day: "same", confidence: 0.6 },
  { key: "evening", phrase: "вечером / к вечеру / до вечера", time: "18:00", day: "same", confidence: 0.7 },
  { key: "end_of_day", phrase: "до конца дня / к концу дня", time: "18:00", day: "same", confidence: 0.7 },
  { key: "end_of_week", phrase: "к концу недели / до конца недели", time: "18:00", day: "friday", confidence: 0.6 },
  { key: "this_week", phrase: "на неделе", time: "18:00", day: "friday", confidence: 0.5 },
  { key: "end_of_month", phrase: "к концу месяца / до конца месяца", time: "18:00", day: "month_end", confidence: 0.6 },
  { key: "day_default", phrase: "сегодня / завтра / послезавтра без времени", time: "18:00", day: "same", confidence: 0.5 },
  { key: "weekday_default", phrase: "к пятнице / в понедельник — день недели без времени", time: "09:00", day: "same", confidence: 0.6 },
];

const PLAIN_WORD_KINDS = [
  { id: "counterparty", label: "Контрагент" },
  { id: "site", label: "Объект" },
  { id: "product", label: "Товар" },
  { id: "term", label: "Термин" },
];

type Plain = Record<string, unknown>;
const record = (value: unknown): Plain => (value && typeof value === "object" && !Array.isArray(value) ? (value as Plain) : {});
const flag = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
const whole = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : fallback;
const text = (value: unknown, fallback: string) => (typeof value === "string" && value.length > 0 ? value : fallback);
const textOrNull = (value: unknown) => (typeof value === "string" ? value : null);
const texts = (value: unknown, fallback: string[] = []) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : fallback);
const oneOf = <T extends string>(value: unknown, list: readonly T[], fallback: T): T => (list.includes(value as T) ? (value as T) : fallback);
const CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const WINDOW_CLOCK = /^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/;
const clock = (value: unknown, fallback: string, pattern = CLOCK) => (typeof value === "string" && pattern.test(value) ? value : fallback);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function plainConventions(raw: unknown): Convention[] {
  const kept = new Map<string, Convention>();
  for (const row of Array.isArray(raw) ? raw : []) {
    const r = record(row);
    const base = PLAIN_CONVENTIONS.find((item) => item.key === r.key);
    if (!base || kept.has(base.key) || typeof r.phrase !== "string" || !clock(r.time, "")) continue;
    if (r.day !== "same" && r.day !== "friday" && r.day !== "month_end") continue;
    const confidence = typeof r.confidence === "number" && r.confidence >= 0 && r.confidence <= 1 ? r.confidence : 0.7;
    kept.set(base.key, { key: base.key, phrase: r.phrase.trim(), time: r.time as string, day: r.day, confidence });
  }
  return PLAIN_CONVENTIONS.map((row) => kept.get(row.key) ?? row);
}

function plainActions(raw: unknown): SecretaryAction[] {
  if (!Array.isArray(raw)) return PLAIN_SECRETARY_ACTIONS;
  const actions: SecretaryAction[] = [];
  for (const row of raw) {
    const r = record(row);
    const code = typeof r.code === "string" ? r.code.trim() : "";
    const label = typeof r.label === "string" ? r.label.trim() : "";
    if (!code || !label) return PLAIN_SECRETARY_ACTIONS;
    const action: SecretaryAction = { code, label, icon: typeof r.icon === "string" ? r.icon.trim() : "", synonyms: texts(r.synonyms).map((word) => word.trim()) };
    if (typeof r.scene === "string") action.scene = r.scene as SecretaryAction["scene"];
    actions.push(action);
  }
  return actions;
}

function plainWordKinds(raw: unknown): { id: string; label: string }[] {
  if (!Array.isArray(raw)) return PLAIN_WORD_KINDS;
  const kinds: { id: string; label: string }[] = [];
  for (const row of raw) {
    const r = record(row);
    const label = typeof r.label === "string" ? r.label.trim() : "";
    if (typeof r.id !== "string" || !r.id || !label) return PLAIN_WORD_KINDS;
    kinds.push({ id: r.id, label });
  }
  return kinds;
}

function plainVocabularyMeta(raw: unknown): CompanySettings["vocabulary_meta"] {
  const meta: CompanySettings["vocabulary_meta"] = {};
  for (const [key, value] of Object.entries(record(raw))) {
    const r = record(value);
    meta[key] = { kind: textOrNull(r.kind), added_at: textOrNull(r.added_at), added_by: textOrNull(r.added_by) };
  }
  return meta;
}

const sortedUnique = <T extends string | number>(items: T[]): T[] => [...new Set(items)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/**
 * A company's settings row as the phone reads it (`fetchSettingsRow`): every section with its
 * defaults, the shapes the server writes kept as they are — the same object `parseCompanySettings`
 * gives for any row the server wrote (settings-plain.test.ts holds the two together). A value of the
 * wrong kind reads as its default; the checks of a save stay the server's (lib/settings.ts).
 */
export function plainCompanySettings(raw: unknown): CompanySettings {
  const row = record(raw);
  const brand = record(row.brand);
  const stt = record(row.stt);
  const parser = record(row.parser);
  const rules = record(row.parser_rules);
  const matching = record(row.matching);
  const points = record(row.points_rules);
  const prices = record(points.reactions);
  const ether = record(row.ether_events);
  const deliveryWindow = record(row.delivery_window);
  const secretary = record(row.secretary);
  const dictionary = record(row.dictionary);
  const report = record(row.daily_report);
  const brief = record(row.morning_brief);
  const retention = record(row.voice_retention);
  const departments = record(row.departments);
  const price = (key: string, fallback: number) => whole(prices[key], fallback, 0, 100000);
  const pay = (key: string, fallback: number, min = 0, max = 1000) => whole(points[key], fallback, min, max);
  const workdays = Array.isArray(report.workdays) ? report.workdays.filter((day): day is number => whole(day, 0, 1, 7) > 0) : [];
  const day = (value: unknown) => (typeof value === "string" && DAY.test(value) ? value : null);
  return {
    brand: { logo_url: textOrNull(brand.logo_url), accent: textOrNull(brand.accent), tagline: textOrNull(brand.tagline) },
    stt: {
      provider: oneOf(stt.provider, STT_PROVIDERS, "openai"),
      fallback: STT_PROVIDERS.includes(stt.fallback as SttProviderKey) ? (stt.fallback as SttProviderKey) : null,
      language: oneOf(stt.language, ["auto", "ru"] as const, "auto"),
    },
    parser: {
      model: text(parser.model, "claude-haiku-4-5"),
      escalation_model: text(parser.escalation_model, "claude-sonnet-5"),
      escalate: flag(parser.escalate, true),
      kinds: normalizeKinds(Array.isArray(parser.kinds) ? texts(parser.kinds) : undefined),
    },
    parser_rules: {
      versions: (Array.isArray(rules.versions) ? rules.versions : []) as CompanySettings["parser_rules"]["versions"],
      request_id: textOrNull(rules.request_id),
    },
    vocabulary: texts(row.vocabulary).filter(Boolean),
    vocabulary_meta: plainVocabularyMeta(row.vocabulary_meta),
    word_kinds: plainWordKinds(row.word_kinds),
    conventions: plainConventions(row.conventions),
    matching: Object.fromEntries(
      (["autoThreshold", "minGap", "ambiguousThreshold", "modelConfidenceYellow"] as const)
        .filter((key) => typeof matching[key] === "number" && (matching[key] as number) >= 0 && (matching[key] as number) <= 1)
        .map((key) => [key, matching[key] as number]),
    ),
    points_enabled: flag(row.points_enabled, false),
    rating_mode: oneOf(row.rating_mode, ["top5", "full"] as const, "top5"),
    mascot_seasons: flag(row.mascot_seasons, true),
    mascot_telegraph: flag(row.mascot_telegraph, true),
    lab_for_all: flag(row.lab_for_all, false),
    dev_tools: flag(row.dev_tools, false),
    points_rules: {
      quick_accept: pay("quick_accept", 1),
      quick_accept_min: pay("quick_accept_min", 10, 1, 240),
      on_time: pay("on_time", 3),
      early: pay("early", 5),
      late_on: flag(points.late_on, false),
      late: pay("late", 5),
      reactions: { like: price("like", 1), fire: price("fire", 10), heart: price("heart", 100), clap: price("clap", 0), zap: price("zap", 0), think: price("think", 0), dislike: price("dislike", 0) },
      daily_report: pay("daily_report", 1),
      daily_report_missed: pay("daily_report_missed", 10),
    },
    ether_events: { merch: flag(ether.merch, true), praise: flag(ether.praise, true) },
    delivery_window: {
      from: clock(deliveryWindow.from, DELIVERY_WINDOW_DEFAULTS.from, WINDOW_CLOCK),
      to: clock(deliveryWindow.to, DELIVERY_WINDOW_DEFAULTS.to, WINDOW_CLOCK),
    },
    secretary: {
      escalate_after_min: whole(secretary.escalate_after_min, 3, 1, 60),
      actions: plainActions(secretary.actions),
      security_phone: typeof secretary.security_phone === "string" ? secretary.security_phone.trim() : "",
    },
    dictionary: { dismissed: texts(dictionary.dismissed), dismissed_words: texts(dictionary.dismissed_words) },
    daily_report: {
      enabled: flag(report.enabled, true),
      workdays: workdays.length > 0 ? sortedUnique(workdays) : [1, 2, 3, 4, 5],
      holidays: sortedUnique(texts(report.holidays).filter((value) => day(value) !== null)),
      work_start: clock(report.work_start, "09:00"),
      remind_at: clock(report.remind_at, "18:00"),
      ask_from: clock(report.ask_from, "17:00"),
      started_on: day(report.started_on),
      checked_on: day(report.checked_on),
    },
    morning_brief: { enabled: flag(brief.enabled, true) },
    voice_retention: {
      closed_days: whole(retention.closed_days, RETENTION_DEFAULTS.closed_days, 7, 3650),
      orphan_days: whole(retention.orphan_days, RETENTION_DEFAULTS.orphan_days, 7, 3650),
    },
    departments: { overdue_days: whole(departments.overdue_days, 2, 0, 14) },
  };
}
