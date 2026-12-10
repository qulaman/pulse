import { afterEach, describe, expect, it } from "vitest";

import { setCompanyNames } from "@/lib/people/names";

import {
  accusativeFirst,
  bossLead,
  bossText,
  bossTextOf,
  delegateStage,
  directorByline,
  directorBylineParts,
  forName,
  fromName,
  genitiveFirst,
  holderByline,
  runnerOf,
  setCompanyDepartments,
  standInWords,
  vacancyWords,
} from "./issued";

afterEach(() => setCompanyNames([]));

describe("fromName — «от Марата»", () => {
  it("declines a man's name ending in a consonant, the surname telling the gender", () => {
    expect(fromName("Марат Оспанов")).toBe("от Марата");
    expect(fromName("Асхат Нурланов")).toBe("от Асхата");
    expect(fromName("Тимур Ибраев")).toBe("от Тимура");
    expect(fromName("Нурлан Жаксыулы")).toBe("от Нурлана");
  });

  it("leaves a woman's name ending in a consonant as it is", () => {
    expect(fromName("Айгерим Сапарова")).toBe("от Айгерим");
    expect(fromName("Жанар Искакова")).toBe("от Жанар");
    expect(fromName("Айгуль Сейтказиева")).toBe("от Айгуль");
  });

  it("declines -а and -я whoever carries them", () => {
    expect(fromName("Дана Жумабаева")).toBe("от Даны");
    expect(fromName("Ольга Петрова")).toBe("от Ольги");
    expect(fromName("Алия Мусина")).toBe("от Алии");
    expect(fromName("Илья Орлов")).toBe("от Ильи");
    expect(fromName("Сергей Ким")).toBe("от Сергея");
  });

  it("keeps a name it cannot be sure of as the roster has it", () => {
    // no surname to tell the gender: «от Айгерима» would be worse than an undeclined «от Марат»
    expect(fromName("Марат")).toBe("от Марат");
    expect(fromName("Ерлан Ким")).toBe("от Ерлан");
    expect(fromName("Сауле Ахметова")).toBe("от Сауле");
    expect(fromName("Мади Каримов")).toBe("от Мади");
  });

  it("declines the first word of a namesake's screen name, the initial stays", () => {
    setCompanyNames(["Ерлан Бекмуханов", "Ерлан Сатов"]);
    expect(fromName("Ерлан Бекмуханов")).toBe("от Ерлана Б.");
    setCompanyNames(["Ерлан Бекмуханов", "Ерлан Байжанов"]);
    expect(fromName("Ерлан Бекмуханов")).toBe("от Ерлана Бекмуханова");
  });

  it("says nothing without a name", () => {
    expect(fromName(null)).toBe("");
    expect(fromName("")).toBe("");
  });

  it("genitiveFirst follows the ending", () => {
    expect(genitiveFirst("Игорь", "m")).toBe("Игоря");
    expect(genitiveFirst("Асель", "f")).toBe("Асель");
    expect(genitiveFirst("Асель", null)).toBe("Асель");
    expect(genitiveFirst("Никита", "m")).toBe("Никиты");
  });
});

const task = (department_id: string | null, author = "Марат Оспанов", assignee = "Ерлан Бекмуханов") => ({
  department_id,
  author: { full_name: author },
  assignee: { full_name: assignee },
});

describe("directorByline", () => {
  it("names the head and the holder of a department's task", () => {
    expect(directorByline(task("sales"))).toBe("Марат → Ерлан");
  });

  it("names only the holder of a task passed down: the doer is the stage's word, «делегирована · Ерлан» (D-269)", () => {
    expect(directorByline(task(null, "Ерлан Сапаров", "Марат Оспанов"), { status: "accepted", assignee: { full_name: "Ерлан Бекмуханов" } })).toBe("Марат");
    // a department's task passed down: no giver either — the people never name the doer
    expect(directorByline(task("sales"), { status: "accepted", assignee: { full_name: "Бекзат Нуров" } })).toBe("Ерлан");
  });

  it("adds nothing to the director's own task in its holder's hands — a company without departments sees no new words", () => {
    expect(directorByline(task(null, "Ерлан Сапаров", "Марат Оспанов"))).toBeNull();
    expect(directorByline(task(null), null)).toBeNull();
  });

  it("a department's task without its author's name adds nothing either", () => {
    expect(directorByline({ department_id: "sales", author: null, assignee: { full_name: "Ерлан Бекмуханов" } })).toBeNull();
  });
});

describe("directorBylineParts — a narrow row cuts the giver first (D-224)", () => {
  it("splits a department's task into the giver and the holder", () => {
    expect(directorBylineParts(task("sales"))).toEqual({ before: "Марат →", holder: "Ерлан", after: null });
  });

  it("under its department's row the head's own order says only the holder", () => {
    expect(directorBylineParts(task("sales"), null, null, "Марат")).toBeNull();
    // another head wrote it (the one above, or one who has gone): the giver stays
    expect(directorBylineParts(task("sales", "Асхат Нурланов"), null, null, "Марат")).toEqual({ before: "Асхат →", holder: "Ерлан", after: null });
  });

  it("a department's task that waits for the director names its department and the vacancy after the holder", () => {
    const vacancy = vacancyWords("Склад");
    expect(directorBylineParts(task("store"), null, vacancy)).toEqual({ before: null, holder: "Ерлан", after: "· Склад · без руководителя" });
    expect(directorByline(task("store"), null, vacancy)).toBe("Ерлан · Склад · без руководителя");
    // the vacancy is a department's: the director's own task is never said so
    expect(directorByline(task(null, "Ерлан Сапаров"), null, vacancy)).toBeNull();
  });

  it("a head away and nobody above at work: the director decides for him, and the card says whose (D-236)", () => {
    const away = vacancyWords("Опт", { fullName: "Ерлан Бекмуханов", away: "vacation" });
    expect(away).toBe("Опт · за Ерлана: в отпуске");
    expect(directorByline(task("opt"), null, away)).toBe("Ерлан · Опт · за Ерлана: в отпуске");
    expect(vacancyWords("Склад", { fullName: "Дана Жумабаева", away: "sick" })).toBe("Склад · за Дану: на больничном");
  });

  it("a task of the director's lane somebody else gave names its giver; the reader's own order does not", () => {
    const lane = { ...task(null, "Ербол Шудабай", "Юля"), author_id: "erbol" };
    expect(directorBylineParts(lane, null, null, null, "director")).toEqual({ before: "Ербол →", holder: "Юля", after: null });
    expect(directorBylineParts({ ...lane, author_id: "director" }, null, null, null, "director")).toBeNull();
    // no reader named — the card as it always was
    expect(directorBylineParts(lane)).toBeNull();
    // a department's task keeps its own rule: its head stays silent under the head's row
    expect(directorBylineParts({ ...task("sales"), author_id: "marat" }, null, null, "Марат", "director")).toBeNull();
  });
});

describe("delegateStage — the ladder of D-194", () => {
  it("says the subtask's stage", () => {
    expect(delegateStage({ status: "sent" })).toBe("поручено");
    expect(delegateStage({ status: "accepted" })).toBe("в работе");
    expect(delegateStage({ status: "rework" })).toBe("доработка");
    expect(delegateStage({ status: "pending_review" })).toBe("на проверке");
    expect(delegateStage(null)).toBeNull();
  });
});

describe("holderByline", () => {
  it("«от Марата» on a department's task, nothing on the director's", () => {
    expect(holderByline(task("sales"))).toBe("от Марата");
    expect(holderByline(task(null, "Ерлан Сапаров"))).toBeNull();
  });
});

describe("bossText — who runs the task, in the holder's words (D-222)", () => {
  const dept = { department_id: "sales" };
  const own = { department_id: null };

  it("the director's task keeps the director", () => {
    expect(bossText("На проверке у директора", own)).toBe("На проверке у директора");
    expect(bossText("Отказ отправлен директору", null)).toBe("Отказ отправлен директору");
  });

  it("a department's task says the head, in every case the phrase needs", () => {
    expect(bossText("На проверке у директора", dept)).toBe("На проверке у руководителя");
    expect(bossText("Отказ отправлен директору", dept)).toBe("Отказ отправлен руководителю");
    expect(bossText("Отозвано директором", dept)).toBe("Отозвано руководителем");
    expect(bossText("Директор вернул: «ещё раз»", dept)).toBe("Руководитель вернул: «ещё раз»");
    expect(bossText("Спросил. Директор ответит в переписке", dept)).toBe("Спросил. Руководитель ответит в переписке");
    expect(bossText("Вопрос директору: «а?» · ждёт ответа директора", dept)).toBe("Вопрос руководителю: «а?» · ждёт ответа руководителя");
  });
});

describe("bossTextOf — a phrase about several tasks", () => {
  it("says the head only when every task is a department's", () => {
    expect(bossTextOf("На проверке у директора", [{ department_id: "a" }, { department_id: "b" }])).toBe("На проверке у руководителя");
    expect(bossTextOf("На проверке у директора", [{ department_id: "a" }, { department_id: null }])).toBe("На проверке у директора");
    expect(bossTextOf("На проверке у директора", [])).toBe("На проверке у директора");
  });
});

describe("bossLead — only the phrase's own first word", () => {
  it("leaves the quoted words alone", () => {
    expect(bossLead("Директор вернул: «покажите директору»", { department_id: "a" })).toBe("Руководитель вернул: «покажите директору»");
    expect(bossLead("Директор вернул: «покажите директору»", { department_id: null })).toBe("Директор вернул: «покажите директору»");
  });
});

describe("runnerOf — who runs a department's task (D-222)", () => {
  // «Компания» ⊃ «Продажи» (Марат) ⊃ «Опт» (Тимур); «Склад» has nobody
  const tree = [
    { id: "top", head_id: "boss-head", parent_id: null },
    { id: "sales", head_id: "marat", parent_id: null },
    { id: "wholesale", head_id: "timur", parent_id: "sales" },
    { id: "store", head_id: null, parent_id: null },
    { id: "store-night", head_id: null, parent_id: "store" },
  ];
  afterEach(() => setCompanyDepartments(null));

  it("the head of the task's department, when the holder is somebody else", () => {
    expect(runnerOf({ department_id: "wholesale", assignee_id: "erlan" }, tree)).toBe("head");
  });

  it("nobody accepts their own work: a head's own task goes to the head above", () => {
    expect(runnerOf({ department_id: "wholesale", assignee_id: "timur" }, tree)).toBe("head");
    // the top head's own task: nobody above — the director
    expect(runnerOf({ department_id: "sales", assignee_id: "marat" }, tree)).toBe("director");
    expect(bossText("На проверке у директора", { department_id: "sales", assignee_id: "marat" }, tree)).toBe("На проверке у директора");
  });

  it("nobody heads the whole way up: the director", () => {
    expect(runnerOf({ department_id: "store-night", assignee_id: "erlan" }, tree)).toBe("director");
    expect(bossText("Отказ отправлен директору", { department_id: "store-night", assignee_id: "erlan" }, tree)).toBe("Отказ отправлен директору");
  });

  it("the tree not known yet, or the department missing from it: «руководитель»", () => {
    expect(runnerOf({ department_id: "sales", assignee_id: "marat" }, null)).toBe("head");
    expect(runnerOf({ department_id: "gone", assignee_id: "erlan" }, tree)).toBe("head");
  });

  it("the screens' tree: once known, every word follows it", () => {
    setCompanyDepartments(tree);
    expect(bossText("На проверке у директора", { department_id: "sales", assignee_id: "marat" })).toBe("На проверке у директора");
    expect(bossText("На проверке у директора", { department_id: "sales", assignee_id: "erlan" })).toBe("На проверке у руководителя");
    expect(bossTextOf("на проверке у директора", [{ department_id: "sales", assignee_id: "erlan" }, { department_id: "store", assignee_id: "erlan" }])).toBe("на проверке у директора");
  });
});

describe("whom a head stands in for (D-236)", () => {
  it("a first name in the accusative, by the ending and the surname", () => {
    expect(accusativeFirst("Марат", "m")).toBe("Марата");
    expect(accusativeFirst("Дана", "f")).toBe("Дану");
    expect(accusativeFirst("Алия", "f")).toBe("Алию");
    expect(accusativeFirst("Сергей", "m")).toBe("Сергея");
    expect(accusativeFirst("Айгуль", "f")).toBe("Айгуль");
    expect(accusativeFirst("Никита", "m")).toBe("Никиту");
    // a consonant the surname cannot place stays as it is
    expect(accusativeFirst("Айгерим", null)).toBe("Айгерим");
  });

  it("«за Ерлана: в отпуске», «за Дану: на больничном»", () => {
    expect(forName("Ерлан Бекмуханов")).toBe("за Ерлана");
    expect(standInWords("Ерлан Бекмуханов", "vacation")).toBe("за Ерлана: в отпуске");
    expect(standInWords("Дана Жумабаева", "sick")).toBe("за Дану: на больничном");
    expect(standInWords(null, "vacation")).toBe("руководитель в отпуске");
  });
});
