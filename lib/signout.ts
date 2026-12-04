import { pluralRu } from "@/lib/text/plural";

/**
 * «2 записи и 1 файл из переписки» — what this phone or computer still holds unsent for the person
 * as he signs out (D-130); empty when nothing.
 */
export function waitingWords(phrases: number, files: number): string {
  return [
    ...(phrases > 0 ? [`${phrases} ${pluralRu(phrases, ["запись", "записи", "записей"])}`] : []),
    ...(files > 0 ? [`${files} ${pluralRu(files, ["файл", "файла", "файлов"])} из переписки`] : []),
  ].join(" и ");
}
