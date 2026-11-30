import { foldRu } from "@/lib/people/search";
import type { SettingsTab } from "@/lib/settings-tabs";

/**
 * Every setting of the desk's «Настройки» and the screens beside them, as the settings search
 * finds them (D-154 wave 3): what it is called, where it lives, and the words people look for it
 * by. `id` is the row's anchor (`set-<id>`) on its tab; a screen's entry has an `href` instead.
 */
export type SettingEntry = {
  id: string;
  title: string;
  /** Where it lives: «Компания», «ИИ-модель», «Словарь»… */
  place: string;
  tab?: SettingsTab;
  href?: string;
  words?: string;
  director?: boolean;
  /** Only for who is not the director: a row the director has in a section of his own (D-215). */
  secretary?: boolean;
  /** Lives in «Лаборатория» or «Данные», or leads there: only for who has the developers' tools. */
  devTools?: boolean;
};

export const SETTINGS_INDEX: SettingEntry[] = [
  // Компания
  { id: "brand-name", tab: "company", place: "Компания", title: "Название компании", words: "имя фирма тоо" },
  { id: "brand-tagline", tab: "company", place: "Компания", title: "Подпись на экране входа", words: "слоган вход" },
  { id: "brand-logo", tab: "company", place: "Компания", title: "Логотип", words: "лого картинка файл бренд" },
  { id: "brand-accent", tab: "company", place: "Компания", title: "Акцентный цвет", words: "цвет бренд акцент контраст" },
  { id: "window-hours", tab: "company", place: "Компания", title: "Тихие часы — когда доставлять уведомления", words: "пуш ночь утро уведомления доставка окно" },
  // «Секретарь» — a section of its own beside the settings (D-197)
  { id: "secretary-buttons", href: "/desk/errands?view=buttons&focus=secretary-buttons", place: "Секретарь", title: "Кнопки секретаря", words: "кофе чай охрана врач заявки зайди просьбы" },
  { id: "secretary-who", href: "/desk/errands?view=settings&focus=secretary-who", place: "Секретарь", title: "Кто секретарь", words: "роль приёмная" },
  { id: "secretary-phone", href: "/desk/errands?view=settings&focus=secretary-phone", place: "Секретарь", title: "Телефон охраны", words: "тревога позвонить" },
  { id: "secretary-repeat", href: "/desk/errands?view=settings&focus=secretary-repeat", place: "Секретарь", title: "Повтор пуша секретарю", words: "напомнить заявка минут" },
  // «Программа»
  { id: "mascot-seasons", tab: "app", place: "Программа", title: "Праздничные наряды маскота", words: "новый год наурыз колпак лицо" },
  { id: "mascot-telegraph", tab: "app", place: "Программа", title: "Лицо сотрудника переживает за дела", words: "маскот волнуется зовёт" },
  // the points game: the director's rows live in «Рейтинг» and «Магазин» (D-215); the secretary, who has neither section, keeps them on her tab
  { id: "points-enabled", tab: "team", place: "Очки и отчёты", title: "Очки включены", words: "баллы рейтинг магазин", secretary: true },
  { id: "rating-mode", tab: "team", place: "Очки и отчёты", title: "Кто видит рейтинг целиком", words: "топ-5 топ рейтинг", secretary: true },
  { id: "points-quick", tab: "team", place: "Очки и отчёты", title: "Очки за быстрое «Принял»", words: "быстро минут принял", secretary: true },
  { id: "points-on-time", tab: "team", place: "Очки и отчёты", title: "Очки за сдачу в срок", words: "срок досрочно", secretary: true },
  { id: "points-late", tab: "team", place: "Очки и отчёты", title: "Штраф за просрочку", words: "минус просрочка опоздание", secretary: true },
  { id: "points-report", tab: "team", place: "Очки и отчёты", title: "Очки за отчёт за день", words: "отчёт штраф несданный", secretary: true },
  { id: "points-reactions", tab: "team", place: "Очки и отчёты", title: "Цена реакций директора", words: "лайк огонь сердце реакция", secretary: true },
  { id: "points-ether", tab: "team", place: "Очки и отчёты", title: "Что попадает в Эфир", words: "похвала награды эфир", secretary: true },
  { id: "game-points-enabled", href: "/desk/rating?view=rules&focus=points-enabled", place: "Рейтинг · Правила", title: "Очки включены", words: "баллы рейтинг магазин", director: true },
  { id: "game-rating-mode", href: "/desk/rating?view=rules&focus=rating-mode", place: "Рейтинг · Правила", title: "Кто видит рейтинг целиком", words: "топ-5 топ рейтинг", director: true },
  { id: "game-points-quick", href: "/desk/rating?view=rules&focus=points-quick", place: "Рейтинг · Правила", title: "Очки за быстрое «Принял»", words: "быстро минут принял", director: true },
  { id: "game-points-on-time", href: "/desk/rating?view=rules&focus=points-on-time", place: "Рейтинг · Правила", title: "Очки за сдачу в срок", words: "срок досрочно", director: true },
  { id: "game-points-late", href: "/desk/rating?view=rules&focus=points-late", place: "Рейтинг · Правила", title: "Штраф за просрочку", words: "минус просрочка опоздание", director: true },
  { id: "game-points-report", href: "/desk/rating?view=rules&focus=points-report-plus", place: "Рейтинг · Правила", title: "Очки за отчёт за день", words: "отчёт штраф несданный", director: true },
  { id: "game-points-reactions", href: "/desk/rating?view=rules&focus=points-reactions-prices", place: "Рейтинг · Правила", title: "Цена реакций директора", words: "лайк огонь сердце реакция", director: true },
  { id: "game-ether-praise", href: "/desk/rating?view=rules&focus=ether-praise", place: "Рейтинг · Правила", title: "Похвала директора — в Эфир", words: "похвала эфир начислить", director: true },
  { id: "game-ether-merch", href: "/desk/shop?focus=ether-merch", place: "Магазин", title: "Выдача наград — в Эфир", words: "награды эфир выдал магазин настройки", director: true },
  { id: "report-enabled", tab: "team", place: "Отчёты", title: "Ежедневный отчёт", words: "отчёт конец дня", director: true },
  { id: "report-days", tab: "team", place: "Отчёты", title: "Рабочие дни", words: "пн пт суббота выходные неделя", director: true },
  { id: "report-holidays", tab: "team", place: "Отчёты", title: "Праздники компании", words: "выходной наурыз курбан", director: true },
  { id: "report-times", tab: "team", place: "Отчёты", title: "Начало дня и напоминание об отчёте", words: "пришёл время напомнить", director: true },
  { id: "report-ask", tab: "team", place: "Отчёты", title: "Пульс просит отчёт с", words: "пульс лента отчёт вечер просит не сдан", director: true },
  { id: "morning-brief", tab: "team", place: "Отчёты", title: "Утренняя сводка сотрудникам", words: "утро пуш дела на сегодня встречи доброе утро", director: true },
  { id: "departments-overdue", tab: "team", place: "Отчёты", title: "Просрочка в отделах", words: "отдел руководитель просрочено сводка порог дней тишина", director: true },
  // ИИ-модель
  { id: "stt-provider", tab: "ai", place: "ИИ-модель", title: "Распознавание речи — провайдер", words: "stt openai whisper deepgram elevenlabs голос" },
  { id: "stt-language", tab: "ai", place: "ИИ-модель", title: "Язык речи", words: "казахский русский смешанная" },
  { id: "parser-model", tab: "ai", place: "ИИ-модель", title: "Модель разбора поручений", words: "claude haiku sonnet deepseek парсер" },
  { id: "parser-escalate", tab: "ai", place: "ИИ-модель", title: "Перепроверка сильной моделью", words: "эскалация вторая модель" },
  { id: "parser-kinds", tab: "ai", place: "ИИ-модель", title: "Что модель различает", words: "виды объявления напоминания встречи заметки" },
  { id: "parser-rules", tab: "ai", place: "ИИ-модель", title: "Правила компании для разбора", words: "промпт правила корпус", devTools: true },
  { id: "conventions", tab: "ai", place: "ИИ-модель", title: "Слова о сроках", words: "до обеда к вечеру утро срок дедлайн" },
  { id: "retention", tab: "ai", place: "ИИ-модель", title: "Хранение записей", words: "аудио голосовые удалять дней" },
  // the screens beside the tabs
  { id: "page-names", href: "/desk/settings/dictionary?tab=names", place: "Словарь", title: "Имена людей — как их зовут вслух", words: "прозвище алиас тёзки" },
  { id: "page-words", href: "/desk/settings/dictionary?tab=words", place: "Словарь", title: "Слова компании", words: "контрагенты объекты словарь термины" },
  { id: "page-lab", href: "/desk/settings/lab", place: "Лаборатория", title: "Сравнение моделей", words: "лаб модели стоимость", devTools: true },
  { id: "page-lab-parser", href: "/desk/settings/lab?tab=parser", place: "Лаборатория", title: "Парсер: правила и песочница", words: "промпт корпус проверка", devTools: true },
  { id: "page-lab-costs", href: "/desk/settings/lab?tab=costs", place: "Лаборатория", title: "Себестоимость клиента", words: "цена расходы деньги", devTools: true },
  { id: "page-data", href: "/desk/settings/data", place: "Данные", title: "Таблицы компании", words: "база логи данные таблица", devTools: true },
  { id: "page-points", href: "/desk/rating", place: "Рейтинг", title: "Места, балансы, споры и история очков", words: "начислить баланс спор рейтинг очки", director: true },
  { id: "page-shop", href: "/desk/shop", place: "Магазин", title: "Награды и выдача заказов", words: "товар награда выдать заказ мерч магазин", director: true },
];

const fold = (text: string) => foldRu(text).replace(/[«»"]/g, "");

/** The entries a query finds — every word of it somewhere in the title, the place or the words; titles first. */
export function searchSettings(query: string, options: { director: boolean; devTools: boolean }): SettingEntry[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const allowed = SETTINGS_INDEX.filter((entry) => (!entry.director || options.director) && (!entry.secretary || !options.director) && (!entry.devTools || options.devTools));
  const scored = allowed
    .map((entry) => {
      const title = fold(entry.title);
      const hay = `${title} ${fold(entry.place)} ${fold(entry.words ?? "")}`;
      if (!words.every((word) => hay.includes(word))) return null;
      const score = words.reduce((sum, word) => sum + (title.startsWith(word) ? 3 : title.includes(word) ? 2 : 1), 0);
      return { entry, score };
    })
    .filter((item): item is { entry: SettingEntry; score: number } => item !== null);
  return scored.sort((a, b) => b.score - a.score).map((item) => item.entry);
}

/** Where an entry is opened: its screen, or its tab with the row to land on. */
export function entryHref(entry: SettingEntry): string {
  return entry.href ?? `/desk/settings?tab=${entry.tab}&focus=${entry.id}`;
}
