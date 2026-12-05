"use client";

import type { KeyboardEvent, RefObject } from "react";

import { useShortcuts } from "@/components/desk/ui/Shortcuts";
import { isPlainKey } from "@/lib/desk/keys";
import { TABS, type RowKey } from "@/lib/desk/tasks";
import type { DirectorTab } from "@/lib/tasks/overview";
import type { TaskWithPeople } from "@/lib/tasks/queries";

import { pressTaskKey } from "./taskKeys";
import { rowsOnScreen } from "./useTaskSelection";

export type TasksKeys = {
  /** the archive's table: ← and → are its own there, not a step between cards */
  archiveTab: boolean;
  /** the task open in the window (D-252): its own keys are the window's */
  openId: string | null;
  gridBox: RefObject<HTMLDivElement | null>;
  /** rows marked right now */
  pickedCount: number;
  pickAll: () => void;
  unpick: () => void;
  pickStep: (from: string | null, to: string) => void;
  pickOne: (id: string) => void;
  /** the row in hand — the window follows it when one is up (D-184) */
  choose: (id: string) => void;
  setTab: (tab: DirectorTab) => void;
  /** the row's letters (`rowKeys`) */
  keysOf: (task: TaskWithPeople) => readonly RowKey[];
  /** O — the caret into the task's answer field */
  reply: (task: TaskWithPeople) => void;
  /** a letter's move on the row */
  press: (action: Exclude<RowKey["action"], "reply">, task: TaskWithPeople) => void;
};

/**
 * The keys of the table of «Задачи» (D-154 wave 3, D-233) and their lines in the «?» help: the
 * arrows and J / K walk the cards (with a window up, the window follows), X, Shift and Ctrl+A mark,
 * Esc takes the marks off, 1–3 the tabs, the row's letters and «.» its moves. While a task's window
 * is up (D-252) the digits, «.» and the letters are the window's — its quick answers, its «Ещё», its
 * moves — never the tab or the card under the veil: the handler leaves them to the window's own
 * listener. Returns the handler the cards and the archive's table call first (true — the key was taken).
 */
export function useTasksKeys(keys: TasksKeys) {
  useShortcuts("Задачи", SHORTCUTS);

  return (event: KeyboardEvent<HTMLDivElement>, row: TaskWithPeople | null): boolean => {
    // Ctrl/Cmd+A — every row in sight is marked
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.code === "KeyA") {
      event.preventDefault();
      keys.pickAll();
      return true;
    }
    if (!isPlainKey(event)) return false;
    if (event.code === "Escape" && keys.pickedCount > 0) {
      // the marks go first; the panel closes on the next Esc
      event.preventDefault();
      keys.unpick();
      return true;
    }
    const order = rowsOnScreen(keys.gridBox.current);
    // J / K and the arrows with Shift go by the reading order — on the cards ← and → too (D-233)
    const forward = event.code === "ArrowDown" || event.code === "KeyJ" || (!keys.archiveTab && event.code === "ArrowRight");
    const backward = event.code === "ArrowUp" || event.code === "KeyK" || (!keys.archiveTab && event.code === "ArrowLeft");
    const step = forward ? 1 : backward ? -1 : 0;
    if (step !== 0 && (event.shiftKey || event.code === "KeyJ" || event.code === "KeyK")) {
      event.preventDefault();
      const here = row ? order.indexOf(row.id) : -1;
      const next = order[here < 0 ? 0 : Math.min(order.length - 1, Math.max(0, here + step))];
      if (!next) return true;
      // Shift+↑/↓ marks as it goes, from the row in hand
      if (event.shiftKey) keys.pickStep(row?.id ?? null, next);
      keys.choose(next);
      return true;
    }
    if (event.shiftKey) return false;
    // a task's window is up: the digits are its quick answers, «.» its «Ещё», the letters its moves
    if (keys.openId) return false;
    if (/^Digit[1-3]$/.test(event.code)) {
      event.preventDefault();
      keys.setTab(TABS[Number(event.code.slice(5)) - 1]);
      return true;
    }
    if (!row) return false;
    if (event.code === "KeyX") {
      event.preventDefault();
      keys.pickOne(row.id);
      return true;
    }
    const taken = pressTaskKey(event.code, row, {
      root: keys.gridBox.current,
      letters: keys.keysOf(row),
      onLetter: (action) => (action === "reply" ? keys.reply(row) : keys.press(action, row)),
    });
    if (taken) event.preventDefault();
    return taken;
  };
}

const SHORTCUTS = [
  { keys: ["←", "→", "↑", "↓"], label: "Выбрать карточку (или J / K — по порядку)" },
  { keys: ["Enter"], label: "Открыть в панели под карточками" },
  { keys: ["A"], label: "Принять сданную" },
  { keys: ["R"], label: "На доработку" },
  { keys: ["O"], label: "Ответить — курсор в поле переписки" },
  { keys: ["N"], label: "Напомнить" },
  { keys: ["D"], label: "Срок — выбор даты" },
  { keys: ["T"], label: "Передать другому" },
  { keys: ["E"], label: "Изменить задачу — текст, срок, человек" },
  { keys: ["."], label: "Все действия строки (или правый клик)" },
  { keys: ["X"], label: "Отметить строку" },
  { keys: ["Shift ↑↓"], label: "Отмечать подряд" },
  { keys: ["Ctrl A"], label: "Отметить все строки" },
  { keys: ["Esc"], label: "Снять отметки, затем закрыть панель" },
  { keys: ["1", "2", "3"], label: "Вкладки: ждут вас · у команды · закрытые" },
  { keys: ["1…6"], label: "В выборе срока — быстрые варианты" },
];
