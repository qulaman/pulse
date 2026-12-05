/**
 * Roles a person may hold, as the console shows them; `director` only through change_director.
 * «Руководитель» is shown, never set here (`roleByStructure`). A zod-free home, so the console's
 * people panel does not carry the validator into the browser.
 */
export const OPS_PERSON_ROLES = ["manager", "employee", "shopkeeper", "secretary"] as const;
