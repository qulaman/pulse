/**
 * «Компания» on the phone is one list (D-244): the sections it leads to, then the company's rules
 * in groups. `?focus=` names a place in that list — a link from another screen («включить очки» on
 * the rating, «Каталог кнопок» of the errands) scrolls to it, and a rule's section opens by itself.
 */
export const COMPANY_GROUPS = ["sections", "look", "rules", "voice", "dev"] as const;
export type CompanyGroup = (typeof COMPANY_GROUPS)[number];

/** The rules that open: one key per closed section of the list. */
export const COMPANY_ITEMS = [
  "company",
  "mascot",
  "window",
  "brief",
  "report",
  "points",
  "secretary",
  "dictionary",
  "stt",
  "parser",
  "conventions",
  "retention",
] as const;
export type CompanyItem = (typeof COMPANY_ITEMS)[number];

export type CompanyFocus = CompanyGroup | CompanyItem;

const ALL: readonly string[] = [...COMPANY_GROUPS, ...COMPANY_ITEMS];

/** An unknown or missing `?focus=` is no focus: the list opens from its top. */
export function parseCompanyFocus(value: string | string[] | undefined): CompanyFocus | null {
  const key = Array.isArray(value) ? value[0] : value;
  return key !== undefined && ALL.includes(key) ? (key as CompanyFocus) : null;
}

/** The DOM id of a place in the list. */
export const companyAnchor = (focus: CompanyFocus) => `company-${focus}`;
