"use client";

import { useParams } from "next/navigation";
import { use } from "react";

import { LoginCard } from "@/components/people/LoginCard";
import { PersonPushCard } from "@/components/people/PersonPushCard";
import { PersonForm, draftOf, patchOf } from "@/components/people/PersonForm";
import { PageHead } from "@/components/ui/PageHead";
import { EditPersonSkeleton } from "@/components/ui/PageSkeletons";
import { assignableRoles, canChangeAccess, canEditPerson, canIssueCode, canResetLogin } from "@/lib/people/access";
import { ROLE_LABEL, usePeople, usePerson, useUpdatePerson } from "@/lib/people/queries";
import { useMe } from "@/lib/tasks/queries";

/**
 * The person's editor (D-104): card, role, status and login on one screen, for the
 * director and the secretary alike. What each may touch comes from lib/people/access —
 * the same rules the database and the routes enforce.
 */
export default function EditPersonPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { id } = useParams<{ id: string }>();
  const { from } = use(searchParams);
  const me = useMe();
  const person = usePerson(id);
  const people = usePeople();
  const update = useUpdatePerson();

  const p = person.data;
  const back = from === "card" && p ? { href: `/people/${id}`, label: p.full_name } : { href: "/people", label: "Команда" };
  const loading = person.isLoading || me.isLoading || people.isLoading;
  const editor = me.data ? { id: me.data.userId, role: me.data.role } : null;

  // the route's skeleton, to the pixel (D-122)
  if (loading) return <EditPersonSkeleton back={back} />;

  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-40">
      {!p || !editor ? (
        <PageHead back={back} title="Сотрудник не найден" tone="muted" />
      ) : (
        // the head of the screen (D-113): the name and what the person is
        <PageHead
          back={back}
          title={p.full_name}
          sub={[
            ROLE_LABEL[p.role],
            p.position?.toLowerCase() === ROLE_LABEL[p.role].toLowerCase() ? null : p.position,
            p.is_active ? null : "не работает",
          ]
            .filter(Boolean)
            .join(" · ")}
        />
      )}
      {!p || !editor ? null : !canEditPerson(editor, p) ? (
        <p className="mt-4 card px-4 py-6 text-center text-[16px] leading-[22px] text-muted">Карточку директора меняет только директор</p>
      ) : (
        <>
          <div className="mt-5">
            <PersonForm
              key={p.id}
              mode="edit"
              initial={draftOf(p)}
              roles={assignableRoles(editor.role, p.role)}
              lockedRole={
                canChangeAccess(editor, p)
                  ? undefined
                  : editor.id === p.id
                    ? "Свою роль и доступ здесь не меняют — иначе можно закрыть себе вход в настройки"
                    : "Роль директора меняет только директор"
              }
              personId={p.id}
              roster={(people.data ?? []).filter((m) => m.id !== id && m.is_active && m.role !== "tv")}
              pending={update.isPending}
              onSubmit={(draft) => update.mutateAsync({ id, patch: patchOf(draft, canChangeAccess(editor, p)) })}
              // the code by its own rule (another director's too); the rest of the login by `canResetLogin`
              footer={canIssueCode(editor, p) ? <LoginCard person={p} manage={canResetLogin(editor, p)} /> : null}
            />
          </div>
          {/* does their phone hear the work (D-114): the truth and «Прислать проверку», no switches */}
          {p.is_active && p.role !== "tv" ? <PersonPushCard userId={p.id} /> : null}
        </>
      )}
    </main>
  );
}
