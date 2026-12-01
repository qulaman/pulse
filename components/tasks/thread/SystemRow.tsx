import { humanAqtobe } from "@/lib/ai/time";
import { bossText, useDepartmentsKey } from "@/lib/tasks/issued";
import type { TaskMessage } from "@/lib/tasks/queries";
import { STATUS_LABEL, type TaskStatus } from "@/lib/tasks/status-text";
import { messageFlags, systemWords } from "@/lib/tasks/thread";

/** The task a thread belongs to, as much as the words of its status lines need: whose department, who holds it. */
export type ThreadBoss = { department_id: string | null; assignee_id?: string | null };

/**
 * A status change or an edit of the order, in the same feed as the words: one thin
 * line, centred, no bubble. The thread is one story — a separate timeline made the
 * reader jump between two lists to learn what happened when.
 */
export function SystemRow({ message, boss = null }: { message: TaskMessage; boss?: ThreadBoss | null }) {
  // the words turn with the company's departments once the phone knows them
  useDepartmentsKey();
  const flags = messageFlags(message);
  const status = flags.newStatus as TaskStatus | null;
  const label =
    message.type === "system"
      ? systemWords(message.content, message.meta)
      : status
        ? // «На проверке у директора», «Отозвано директором»: a department's task is its head's (D-222)
          bossText(STATUS_LABEL[status] ?? status, boss)
        : "Статус изменён";

  return (
    <p className="py-1 text-center text-[12px] leading-4 text-muted" data-testid="system-row">
      {label} · <span className="nums">{humanAqtobe(new Date(message.created_at))}</span>
    </p>
  );
}
