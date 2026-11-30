import type { Department } from "@/lib/people/org";

/**
 * A head's «Команда» on the desk (D-229): the department he heads, the departments of his tree (his
 * own and the groups under it — `reach.departments` of `useMyBranch`) and the people of his branch
 * (`branch`). The screens show him only this; what he may change is `headEditable` and the SQL.
 */
export type HeadScope = { department: Department; tree: ReadonlySet<string>; branch: ReadonlySet<string> };
