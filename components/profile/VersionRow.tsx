"use client";

import { useState } from "react";

import { Row } from "@/components/ui/Row";
import { UpdateIcon } from "@/components/profile/icons";
import { toast } from "@/components/ui/Toast";
import { useUpdateRequest } from "@/lib/update/client";
import { useServerVersion } from "@/lib/update/queries";
import { useHydrated } from "@/lib/useHydrated";
import { BUILD, versionStatus } from "@/lib/version";
import { useOnline } from "@/lib/useOnline";

/**
 * Profile row «Версия» (D-115): whether this phone runs the server's build. «актуальная» in
 * green, «обновить» in the accent — one tap updates; otherwise a tap asks the server again.
 * Under the title — the build itself, «от 24 сент., 14:05»: the version is said once (D-244);
 * its hash is for developers, not here. `label` comes from the server page: the build the page
 * came from, the same words in the server's HTML and in the browser.
 */
export function VersionRow({ label }: { label: string }) {
  const server = useServerVersion();
  const isOnline = useOnline();
  const request = useUpdateRequest((state) => state.request);
  const [checking, setChecking] = useState(false);
  // the page streams in after the layout: by the time this row hydrates the layout may
  // already hold the answer, while the server drew «проверяю…» — hydrate as the server did
  const hydrated = useHydrated();
  const status = hydrated && isOnline ? versionStatus(BUILD, server.data) : "unknown";
  const due = status === "outdated" || status === "required";

  // no `isFetching` here: the server renders the row before the first ask, the browser
  // already mid-ask — the first frame has to read the same on both
  const value =
    status === "current"
      ? "актуальная"
      : due
        ? "обновить"
        : !isOnline
          ? "нет связи"
          : hydrated && server.isError
            ? "проверить"
            : "проверяю…";

  const check = async () => {
    setChecking(true);
    const result = await server.refetch();
    setChecking(false);
    if (result.error || !result.data) toast("Не получилось проверить. Попробую позже");
    else if (versionStatus(BUILD, result.data) === "current") toast("Это последняя версия");
  };

  return (
    <Row
      icon={<UpdateIcon />}
      title="Версия"
      sub={label}
      value={value}
      valueColor={status === "current" ? "var(--ok)" : due ? "var(--accent)" : undefined}
      busy={checking}
      disabled={!isOnline}
      onClick={due ? request : () => void check()}
    />
  );
}
