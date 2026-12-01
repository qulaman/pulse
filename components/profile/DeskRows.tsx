"use client";

import { useEffect, useState } from "react";

import { DesktopIcon } from "@/components/profile/icons";
import { Row, RowGroup } from "@/components/ui/Row";
import { toast } from "@/components/ui/Toast";
import { goDeskView } from "@/lib/desk/device";

/**
 * «На компьютере» in the phone profile of the director and the secretary (D-153 §11): the desk
 * and its address to type on a computer. «Версия для компьютера» takes off the «Телефонная версия»
 * this browser may hold and goes to the desk. The company's sections and rules have a row of their
 * own on top of the profile — «Компания» (D-244).
 */
export function DeskRows() {
  // the address is this site's own, known only in the browser: drawn once mounted, no mismatch
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setOrigin(window.location.origin), 0);
    return () => clearTimeout(timer);
  }, []);
  const address = origin ? `${origin}/desk` : "";
  // what to type: the host and the path, the scheme a browser adds itself; never cut (3.1)
  const shown = address.replace(/^https?:\/\//, "");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      toast("Скопировал адрес");
    } catch {
      toast("Не получилось скопировать — адрес можно набрать руками");
    }
  };

  return (
    <>
      <h2 className="eyebrow mt-6 px-1">На компьютере</h2>
      <RowGroup className="mt-2">
        <Row icon={<DesktopIcon />} title="Версия для компьютера" onClick={() => goDeskView("/desk")} />
        <div className="flex min-h-[44px] items-center gap-3 px-4 py-2">
          <span className="nums min-w-0 flex-1 break-all text-[13px] leading-4 text-muted" data-testid="desk-address">
            {shown || " "}
          </span>
          <button
            type="button"
            disabled={!address}
            onClick={() => void copy()}
            className="shrink-0 font-display text-[14px] font-semibold leading-[18px] text-accent disabled:opacity-40"
          >
            Скопировать
          </button>
        </div>
      </RowGroup>
    </>
  );
}
