import type { Role } from "@/lib/routes";

/**
 * What «Профиль» on the desk says about this computer's notifications and its sound, by role (E-7):
 * each role hears what its desk really does. The director — his rules below; the secretary — the
 * requests at once, «Охрана» until taken; a head of a department (D-229) has no requests and no
 * «Охрана»: his tasks come in the company's working hours, and the one call of his desk is a meeting
 * a quarter of an hour ahead (`MeetingRing`).
 */
export type ProfileWords = {
  /** under «Этот компьютер» of «Уведомления в этом браузере» */
  push: string;
  /** under «Звук, пока открыт Pulse» */
  sound: string;
  /** under «Звуки действий»: the remote's keys are the director's alone (D-199) */
  actions: string;
  /** the role whose default the sound switch keeps (`useDeskSound`) — the shell reads the same */
  soundRole: "director" | "secretary" | "manager";
};

/** The sounds of the person's own presses, with the keys of the requests where the role has them. */
const ACTIONS_WITH_KEYS = "Щелчок кнопок и клавиш пульта, «отправлено», «готово», «Отменить» — в ответ на ваши нажатия";

export function profileWords(role: Role): ProfileWords {
  if (role === "director") {
    return {
      push: "Задачи, ответы и заявки — по правилам ниже",
      sound: "Мягкий звонок, когда вас ждёт посетитель, сообщение или вопрос секретаря",
      actions: ACTIONS_WITH_KEYS,
      soundRole: "director",
    };
  }
  if (role === "manager") {
    return {
      push: "Задачи и ответы по ним — в рабочие часы компании",
      sound: "Звонок за 15 минут до встречи",
      actions: "Щелчок кнопок, «отправлено», «готово», «Отменить» — в ответ на ваши нажатия",
      soundRole: "manager",
    };
  }
  return {
    push: "Заявки и напоминания — сразу, задачи — в рабочие часы компании",
    sound: "Мягкий звонок на новую просьбу; «Охрана» звенит, пока её не возьмут",
    actions: ACTIONS_WITH_KEYS,
    soundRole: "secretary",
  };
}
