import { pluralRu } from "@/lib/text/plural";

/**
 * «2 записи, 1 файл из переписки и 3 действия» — what this phone or computer still holds unsent for
 * the person as he signs out (D-130): recordings, files of a thread, taps waiting in the outbox
 * (a hand-in, a message, a report), notes and boards; empty when nothing.
 */
export function waitingWords(phrases: number, files: number, taps = 0, notes = 0): string {
  const parts = [
    ...(phrases > 0 ? [`${phrases} ${pluralRu(phrases, ["запись", "записи", "записей"])}`] : []),
    ...(files > 0 ? [`${files} ${pluralRu(files, ["файл", "файла", "файлов"])} из переписки`] : []),
    ...(taps > 0 ? [`${taps} ${pluralRu(taps, ["действие", "действия", "действий"])}`] : []),
    ...(notes > 0 ? [`${notes} ${pluralRu(notes, ["заметка", "заметки", "заметок"])}`] : []),
  ];
  return parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} и ${parts[parts.length - 1]}`;
}
