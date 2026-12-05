import { apiOk } from "@/lib/api/respond";
import { issueOpsCode, loadCompany, loadPerson } from "@/lib/ops/accounts";
import { PersonLoginBodySchema, type PersonLoginAnswer } from "@/lib/ops/contract";
import { opsRpc } from "@/lib/ops/db";
import { OpsRpcError } from "@/lib/ops/guard";
import { withOps } from "@/lib/ops/handler";

/**
 * A code for a person of a company (D-135 by the console's hand). The code is issued first and the
 * journal written after it, before the answer: a code is never shown without a line about it, and
 * a code that could not be issued (`too_many_codes`, a blip) leaves no line that would make the
 * next press of the same dialog a «repeat». On a repeat of a request already done there is no code
 * to show — the base keeps only its hash (`no_code: "replayed"`).
 */
export const POST = withOps(
  {
    schema: PersonLoginBodySchema,
    action: "issue_login_code",
    company: ({ body }) => body.company_id,
    target: ({ params }) => ({ user_id: params.id }),
    replay: () => ({ login: null, no_code: "replayed" }),
  },
  async ({ req, service, ticket, body, params }) => {
    const person = await loadPerson(service, body.company_id, params.id);
    if (!person.is_active) throw new OpsRpcError("inactive");
    const company = await loadCompany(service, body.company_id);

    const login = await issueOpsCode(service, req, {
      userId: params.id,
      name: person.full_name,
      company,
      requestId: body.client_request_id,
    });
    // a journal that fails here throws: the code issued a moment ago is never shown, so never usable
    await opsRpc(service, "ops_log_action", {
      p_ticket: ticket,
      p_action: "issue_login_code",
      p_company: body.company_id,
      p_result: { user_id: params.id },
    });
    return apiOk({ login, duplicate: false } satisfies PersonLoginAnswer);
  },
);
