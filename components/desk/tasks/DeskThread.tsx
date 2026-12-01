"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Ban, Check, CheckCheck, CircleDot, Clock, Inbox, Paperclip, RotateCcw, Send, Undo2, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type DragEvent } from "react";

import { MiniMark } from "@/components/brand/MiniMark";
import { Face, useAvatars } from "@/components/desk/ui/Face";

import { messageFlags } from "@/components/tasks/TaskThread";
import { PhotoMessage } from "@/components/tasks/PhotoMessage";
import { VoiceMessage } from "@/components/tasks/thread/VoiceMessage";
import { toast } from "@/components/ui/Toast";
import { humanAqtobe } from "@/lib/ai/time";
import { clearDraft, readDraft, writeDraft } from "@/lib/desk/drafts";
import { DESK_STATUS_LABEL, opensRun, type LoadState } from "@/lib/desk/tasks";
import { PHOTO_MIME, shrinkPhoto, uploadPhotoBlob } from "@/lib/files/photo";
import { claimMedia, dropMedia, handOverMedia, keepMedia, releaseMedia, type PendingMedia } from "@/lib/media/pending";
import { showKeptMedia } from "@/lib/media/show";
import { shortName } from "@/lib/people/names";
import { TIME_ANSWER_WORD } from "@/lib/tasks/lifecycle";
import type { TaskActions } from "@/lib/tasks/mutations";
import { fetchEarlierMessages, isPendingMessage, prependMessages, THREAD_PAGE, type Me, type TaskMessage } from "@/lib/tasks/queries";
import { receiptLine, useThreadReceipt } from "@/lib/tasks/receipts";
import { TEXT, type TaskStatus } from "@/lib/tasks/status-text";
import { dayLabel, messageState, startsNewDay, systemWords, withoutPassedRevoke } from "@/lib/tasks/thread";
import { fitHeight } from "@/lib/ui/fitHeight";
import { useUpdateHold } from "@/lib/update/client";

import { LoadNote } from "./LoadState";

/** Eight lines of the field, then the words scroll. */
const MAX_FIELD_PX = 8 * 20 + 18;

/** What a message is, in the thread's own small words: «Отчёт», «Вопрос · ждёт ответа», «Причина отказа». */
function tagOf(message: TaskMessage): { text: string; tone: "warn" | "danger" | "muted" } | null {
  const flags = messageFlags(message);
  if (flags.report) return { text: flags.partial ? "Отчёт · сделано не всё" : "Отчёт", tone: "muted" };
  if (flags.timeRequest) return { text: `Просьба о сроке · ${flags.timeAnswer ? TIME_ANSWER_WORD[flags.timeAnswer] : "ждёт ответа"}`, tone: flags.timeAnswer ? "muted" : "warn" };
  if (flags.handoffNote) return { text: "При передаче", tone: "muted" };
  if (flags.declineReason) return { text: "Причина отказа", tone: "danger" };
  if (flags.reworkComment) return { text: "Комментарий к доработке", tone: "muted" };
  if (flags.isQuestion) return { text: flags.answered ? "Вопрос · отвечено" : "Вопрос · ждёт ответа", tone: flags.answered ? "muted" : "warn" };
  return null;
}

const TAG_COLOR = { warn: "var(--warn)", danger: "var(--danger)", muted: "var(--text-muted)" } as const;

/** The mark of a line of the order's history on the thread's rail. */
const EVENT_ICON: Partial<Record<TaskStatus, LucideIcon>> = {
  sent: Send,
  scheduled: Clock,
  accepted: Check,
  in_progress: Check,
  pending_review: Inbox,
  done: CheckCheck,
  rework: RotateCcw,
  declined: Ban,
  revoked: Undo2,
};

/** «0:07» of a voice kept on the computer for want of network. */
function durationOf(message: TaskMessage): number | null {
  const value = (message.meta as { duration_ms?: unknown } | null)?.duration_ms;
  return typeof value === "number" && value > 0 ? value : null;
}

function keptHere(message: TaskMessage): boolean {
  return (message.meta as { kept?: unknown } | null)?.kept === true && !message.file_path;
}

/** «Принята · 14:41» — a line of the order's own history in the same feed (D-64 §4). */
function HistoryLine({ message }: { message: TaskMessage }) {
  const status = messageFlags(message).newStatus as TaskStatus | null;
  // «Передал Глеб» — a name with no case to decline; the old rows said «Передана от Глеб» (D-226, `systemWords`)
  const label = message.type === "system" ? systemWords(message.content) : status ? (DESK_STATUS_LABEL[status] ?? status) : "Статус изменён";
  const Mark = (status && EVENT_ICON[status]) || CircleDot;
  return (
    <p className="tasks-event flex items-baseline gap-2 py-1 text-[12px] leading-4 text-muted" data-testid="system-row" data-status={status ?? undefined}>
      <span aria-hidden className="tasks-ico tasks-event-mark">
        <Mark size={10} strokeWidth={2.6} />
      </span>
      {/* «Текст изменён · было «…»» is read whole: up to three lines, then the rest in the hint (D-203) */}
      <span className="min-w-0 line-clamp-3 [overflow-wrap:anywhere]" title={label}>
        {label}
      </span>
      <span className="nums shrink-0">{humanAqtobe(new Date(message.created_at)).replace(/^сегодня /, "")}</span>
    </p>
  );
}

/**
 * The thread at the desk's density (D-154 wave 3): one column of words, not bubbles left and right —
 * a name and a time open a run of one person's words, the next ones within five minutes hang under
 * it; the order's history as quiet lines; photos and voices in place; what is on its way with a
 * clock, what failed with «повторить»; under the director's last word, how far it got (principle 8).
 * The panel or the page scrolls it — the thread has no scroller of its own. A thread that did not
 * load says so: «Переписки пока нет» is said only of one that came back empty.
 */
export function DeskThread({
  taskId,
  me,
  messages,
  loading,
  load,
  onRetry,
  actions,
}: {
  taskId: string;
  me: Me;
  messages: TaskMessage[] | undefined;
  loading: boolean;
  load: LoadState;
  onRetry: () => void;
  actions: TaskActions;
}) {
  const queryClient = useQueryClient();
  const avatars = useAvatars();
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const receipt = useThreadReceipt(taskId, true, me.userId);
  const line = receiptLine(receipt.data);
  const rows = withoutPassedRevoke(messages ?? []);
  const lastMine = [...rows].reverse().find((message) => message.sender_id === me.userId && !isPendingMessage(message));

  const showEarlier = async () => {
    const oldest = rows.find((message) => !isPendingMessage(message));
    if (!oldest) return;
    setLoadingMore(true);
    try {
      const page = await fetchEarlierMessages(taskId, oldest.seq);
      if (page.length < THREAD_PAGE) setHasMore(false);
      if (page.length > 0) prependMessages(queryClient, taskId, page);
    } finally {
      setLoadingMore(false);
    }
  };
  const retry = (message: TaskMessage) =>
    actions.sendMessage({ taskId, companyId: me.companyId, text: message.content ?? "", filePath: message.file_path, type: message.type as "text" | "photo" | "voice", id: message.id });

  if (loading && rows.length === 0) return <p className="py-2 text-[13px] leading-5 text-muted"><MiniMark state="busy" tone="var(--accent)" className="mr-2" />Загружаю переписку…</p>;
  if (rows.length === 0 && load.kind === "failed") return <LoadNote state={load} failed="Переписка не загрузилась" onRetry={onRetry} className="py-2" />;
  if (rows.length === 0) return <p className="py-2 text-[13px] leading-5 text-muted">Переписки пока нет — вопрос, отчёт или фото появятся здесь</p>;

  return (
    // the thread as a timeline: a rail down the left, a face where a person's run opens, the
    // order's history as marks on the rail (D-174)
    <div className="tasks-thread flex flex-col" data-testid="thread">
      <LoadNote state={load} failed="Новые сообщения не загрузились" onRetry={onRetry} className="pb-1" />
      {rows.length >= THREAD_PAGE && hasMore ? (
        <button type="button" onClick={() => void showEarlier()} disabled={loadingMore} className="tasks-earlier mb-2 self-start py-1 text-[12px] leading-4 text-muted hover:text-text">
          {loadingMore ? (
            <>
              <MiniMark state="busy" tone="var(--accent)" className="mr-1.5" />
              Загружаю…
            </>
          ) : (
            "Показать раньше"
          )}
        </button>
      ) : null}
      {rows.map((message, index) => {
        const previous = rows[index - 1];
        const day = startsNewDay(previous, message);
        const system = message.type === "status_change" || message.type === "system";
        const head = day || opensRun(previous, message);
        const mine = message.sender_id === me.userId;
        const state = messageState(message);
        const tag = system ? null : tagOf(message);
        const name = mine ? me.fullName : (message.sender?.full_name ?? "");
        return (
          <div key={message.id} className="tasks-line">
            {day ? (
              <p className={`tasks-day text-[12px] leading-4 text-muted ${index > 0 ? "mt-3 border-t border-border pt-1" : "pt-1"}`} data-testid="day-separator">
                <span>{dayLabel(message.created_at)}</span>
              </p>
            ) : null}
            {system ? (
              <HistoryLine message={message} />
            ) : (
              <div
                className={`tasks-msg group/message ${head ? "mt-1.5" : ""} ${state === "pending" ? "opacity-60" : ""}`}
                data-testid="message-row"
                data-state={state}
                data-head={head ? "" : undefined}
                data-mine={mine ? "" : undefined}
              >
                {head ? (
                  <span aria-hidden className="tasks-ico tasks-msg-face">
                    <Face person={{ id: message.sender_id, full_name: name || "—", avatar_url: avatars.get(message.sender_id) ?? null }} size={24} />
                  </span>
                ) : null}
                <div className="min-w-0">
                  {head ? (
                    <p className="flex items-baseline gap-2 text-[13px] leading-5">
                      <span className="font-semibold">{mine ? "Вы" : shortName(message.sender?.full_name) || "—"}</span>
                      <span className="nums text-muted">{humanAqtobe(new Date(message.created_at)).replace(/^сегодня /, "")}</span>
                      {state === "pending" ? <span className="text-muted">· отправляю…</span> : null}
                    </p>
                  ) : null}
                  {tag ? (
                    <p className="tasks-tag text-[12px] font-medium leading-4" data-tone={tag.tone} style={{ color: TAG_COLOR[tag.tone], "--tone": TAG_COLOR[tag.tone] } as CSSProperties}>
                      {tag.text}
                    </p>
                  ) : null}
                  {message.content ? <p className="max-w-[76ch] whitespace-pre-line text-[14px] leading-5 [overflow-wrap:anywhere]">{message.content}</p> : null}
                  {keptHere(message) ? (
                    <p className="text-[13px] leading-5 text-muted" data-testid="message-kept">
                      {message.type === "voice" ? `Голосовое 0:${String(Math.max(1, Math.round((durationOf(message) ?? 0) / 1000))).padStart(2, "0")}` : "Фото"} · ждёт связи
                    </p>
                  ) : null}
                  {message.type === "photo" && message.file_path && state === "sent" ? (
                    <div className="tasks-photo max-w-[340px]">
                      <PhotoMessage messageId={message.id} />
                    </div>
                  ) : null}
                  {message.type === "voice" && message.file_path && state === "sent" ? (
                    <div className="tasks-voice mt-1 max-w-[300px]">
                      <VoiceMessage messageId={message.id} durationMs={durationOf(message)} />
                    </div>
                  ) : null}
                  {state === "failed" ? (
                    <button type="button" onClick={() => retry(message)} className="text-[12px] leading-4 text-danger underline decoration-dotted underline-offset-2">
                      не отправилось · повторить
                    </button>
                  ) : null}
                  {line && lastMine?.id === message.id && state === "sent" ? (
                    <p className="tasks-receipt mt-0.5 flex flex-wrap items-center gap-x-1 text-[12px] leading-4 text-muted" data-testid="thread-receipt">
                      <CheckCheck aria-hidden size={14} className="tasks-ico shrink-0" />
                      {line.text}
                      {/* at night the words wait for the morning — unless the director says «now» (D-129) */}
                      {line.held ? (
                        <>
                          {" · "}
                          <button type="button" className="text-accent underline-offset-2 hover:underline" onClick={() => actions.sendNow(taskId)} data-testid="thread-send-now">
                            отправить сейчас
                          </button>
                        </>
                      ) : null}
                    </p>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * The answer field of the desk (D-154 wave 3): Enter sends, Shift+Enter breaks the line, a picture
 * pasted (Ctrl+V), dropped or attached goes as a photo with the words as its caption. The photo is
 * kept in the browser before it is sent (principle 5, D-130): with no network it waits in the thread
 * and goes later under the same id. A voice is the phone's — the desk writes. What is typed lives
 * by the task (`lib/desk/drafts.ts`): another row, a closed panel or a reload take none of it; it
 * is let go when it is handed to the thread, which holds the words from there — with a clock, in
 * the outbox with no network, with «повторить» when the server refuses.
 */
export function DeskComposer(props: ComposerProps) {
  // one field per task: the words of one never show under another
  return <Composer key={props.taskId} {...props} />;
}

type ComposerProps = {
  taskId: string;
  me: Me;
  actions: TaskActions;
  placeholder?: string;
  onSent?: () => void;
};

function Composer({ taskId, me, actions, placeholder = "Ответить…", onSent }: ComposerProps) {
  const [draft, setDraftText] = useState(() => readDraft(me.userId, taskId));
  const setDraft = (text: string) => {
    setDraftText(text);
    writeDraft(me.userId, taskId, text);
  };
  const dropDraft = () => {
    setDraftText("");
    clearDraft(me.userId, taskId);
  };
  const [uploading, setUploading] = useState(false);
  const [over, setOver] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  // a photo is carried by this page until it is uploaded: an app update waits (D-115)
  useUpdateHold(uploading);

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    fitHeight(el, MAX_FIELD_PX, el.offsetHeight - el.clientHeight);
  }, [draft]);

  const sendText = () => {
    const text = draft.trim();
    if (!text) return;
    actions.sendMessage({ taskId, companyId: me.companyId, text });
    dropDraft();
    onSent?.();
  };

  const sendPhoto = async (picked: File | null | undefined) => {
    if (!picked || !picked.type.startsWith("image/") || uploading) return;
    setUploading(true);
    try {
      const { blob, ext } = await shrinkPhoto(picked);
      const text = draft.trim();
      const item: PendingMedia = {
        id: crypto.randomUUID(),
        kind: "photo",
        userId: me.userId,
        companyId: me.companyId,
        taskId,
        crid: crypto.randomUUID(),
        blob,
        mime: PHOTO_MIME[ext],
        ext,
        durationMs: null,
        text,
        partial: false,
        filePath: null,
        createdAt: new Date().toISOString(),
        attempts: 0,
      };
      // the same way as the phone's field: kept first, sent, or left waiting in the thread
      const kept = await keepMedia(item);
      if (kept) claimMedia(item.id);
      try {
        const filePath = await uploadPhotoBlob(blob, ext, item.crid);
        actions.sendMessage({ id: item.id, taskId, companyId: me.companyId, text, filePath, type: "photo" });
        if (kept) {
          releaseMedia(item.id);
          void dropMedia(item.id);
        }
      } catch {
        if (!kept) {
          toast(TEXT.photoFailed);
          return;
        }
        showKeptMedia(queryClient, item, me);
        handOverMedia(item.id);
        toast("Нет связи. Фото отправлю, как появится");
      }
      dropDraft();
      onSent?.();
    } finally {
      setUploading(false);
      if (file.current) file.current.value = "";
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const picture = [...event.clipboardData.files].find((one) => one.type.startsWith("image/"));
    if (!picture) return;
    event.preventDefault();
    void sendPhoto(picture);
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    setOver(false);
    const picture = [...event.dataTransfer.files].find((one) => one.type.startsWith("image/"));
    if (!picture) return;
    event.preventDefault();
    void sendPhoto(picture);
  };

  return (
    <div
      data-testid="desk-composer"
      onDragOver={(event) => {
        if (![...event.dataTransfer.items].some((item) => item.kind === "file")) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      data-over={over ? "" : undefined}
      className={`tasks-composer rounded-[2px] border transition-colors duration-[140ms] focus-within:border-accent ${over ? "border-dashed border-accent" : "border-border"}`}
    >
      <input ref={file} type="file" accept="image/*" className="hidden" aria-label="Приложить фото" onChange={(event) => void sendPhoto(event.target.files?.[0])} />
      <textarea
        ref={field}
        rows={1}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onPaste={onPaste}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          if (event.shiftKey && !event.ctrlKey && !event.metaKey) return;
          event.preventDefault();
          sendText();
        }}
        placeholder={over ? "Отпустите — фото уйдёт в переписку" : placeholder}
        aria-label="Ответ в переписку"
        className="no-bar block min-h-[40px] w-full resize-none bg-transparent px-3 py-2.5 text-[14px] leading-5 outline-none placeholder:text-muted"
      />
      <div className="flex items-center gap-2 px-1.5 pb-1.5">
        <button
          type="button"
          onClick={() => file.current?.click()}
          disabled={uploading}
          title="Приложить фото — или вставьте его (Ctrl+V), или перетащите сюда"
          aria-label="Приложить фото"
          className="flex h-7 w-7 items-center justify-center rounded-[2px] text-muted transition-colors duration-[140ms] hover:bg-surface-2 hover:text-text disabled:opacity-50"
        >
          {uploading ? (
            <MiniMark state="busy" size={16} />
          ) : (
            <Paperclip size={16} aria-hidden />
          )}
        </button>
        <span className="min-w-0 flex-1 truncate text-[12px] leading-4 text-muted">{uploading ? "Отправляю фото…" : draft.trim() ? "Enter — отправить" : ""}</span>
        <button
          type="button"
          onClick={sendText}
          disabled={!draft.trim()}
          className="tasks-send desk-move inline-flex h-7 items-center gap-1.5 rounded-[2px] border px-2 text-[13px] leading-4 transition-opacity duration-[140ms] disabled:opacity-30"
          data-testid="desk-composer-send"
        >
          Отправить
          <ArrowUp aria-hidden size={14} className="tasks-ico" />
        </button>
      </div>
    </div>
  );
}

/** The caret into the answer field under `root` — the thread may still be landing: a few tries, then nothing. */
export function focusComposer(root: Element | null, tries = 8) {
  const field = root?.querySelector<HTMLTextAreaElement>('[data-testid="desk-composer"] textarea');
  if (field) {
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: "nearest" });
    return;
  }
  if (tries > 0) setTimeout(() => focusComposer(root, tries - 1), 120);
}
