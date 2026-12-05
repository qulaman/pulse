"use client";

import { useEffect, type ReactNode } from "react";

import { ReportsIcon } from "@/components/daily-report/icons";
import { useTabRole } from "@/components/RoleScope";
import { CompanyForm } from "@/components/settings/CompanyForm";
import { SettingsDraftProvider, useOptionalDraft } from "@/components/settings/draft";
import { CupIcon, GiftIcon, LoadIcon, PodiumIcon, SparkIcon, TableIcon } from "@/components/settings/icons";
import {
  ConventionsSection,
  DailyReportSection,
  DictionarySection,
  MascotSection,
  MorningBriefSection,
  ParserSection,
  PointsSection,
  SecretarySection,
  SttSection,
  WindowSection,
} from "@/components/settings/sections";
import { VoiceRetentionSection } from "@/components/settings/VoiceRetentionSection";
import { DisclosureStartsOpen } from "@/components/ui/Disclosure";
import { Row, RowGroup } from "@/components/ui/Row";
import { SettingsSectionsBone } from "@/components/ui/Skeleton";
import { companyAnchor, type CompanyFocus, type CompanyGroup, type CompanyItem } from "@/lib/settings-focus";

/** How many rules each group holds for the role — the skeleton draws as many closed sections. */
function companyRuleCounts(director: boolean): Record<"look" | "rules" | "voice", number> {
  return { look: 2, rules: director ? 5 : 3, voice: 5 };
}

/** A group of the list: its small heading and what stands under it. */
function CompanyGroupBlock({ id, title, first = false, children }: { id: CompanyGroup; title: string; first?: boolean; children: ReactNode }) {
  return (
    <section id={companyAnchor(id)} aria-label={title}>
      <h2 className={`eyebrow px-1 ${first ? "mt-5" : "mt-7"}`}>{title}</h2>
      <div className="mt-2 flex flex-col gap-2">{children}</div>
    </section>
  );
}

/**
 * «Разделы»: the screens that have no tab on this person's bar. The director's bar holds the
 * tasks, the calendar and the wall remote already; the secretary's — the calendar and the rating,
 * and her requests are a ball of her Лента. A row here is a way to a screen, never a rule.
 */
function CompanySectionRows({ director }: { director: boolean }) {
  return (
    <RowGroup>
      <Row icon={<LoadIcon />} title="Команда" sub={director ? "Люди, загрузка, доступ" : "Люди и доступ"} href="/people" />
      {director ? <Row icon={<ReportsIcon />} title="Отчёты" sub="Кто что сделал за день" href="/reports" /> : null}
      {director ? <Row icon={<PodiumIcon />} title="Рейтинг" sub="Очки и динамика" href="/rating" /> : null}
      <Row icon={<GiftIcon />} title="Магазин" sub="Награды и выдача" href="/shop" />
      <Row icon={<CupIcon />} title="Заявки" sub="Кофе, врач, «зайди ко мне»" href="/secretary" />
    </RowGroup>
  );
}

/** One rule of the list: the place a link can be aimed at; aimed at, its section stands open. */
function Item({ id, focus, children }: { id: CompanyItem; focus: CompanyFocus | null; children: ReactNode }) {
  return (
    <div id={companyAnchor(id)}>
      <DisclosureStartsOpen.Provider value={focus === id}>{children}</DisclosureStartsOpen.Provider>
    </div>
  );
}

/**
 * A rule that reads the company settings: one closed-section bone until they are here. The bone
 * stands for exactly this section — the list's length is known before the data (D-122).
 */
function Rule({ id, focus, children }: { id: CompanyItem; focus: CompanyFocus | null; children: ReactNode }) {
  const ready = useOptionalDraft() !== null;
  return (
    <Item id={id} focus={focus}>
      {ready ? children : <SettingsSectionsBone count={1} grow={false} />}
    </Item>
  );
}

/**
 * A link aimed at a place of the list brings it under the navigation bar. After the router has
 * placed the new screen (it scrolls a fresh screen to its top), hence the two frames.
 */
function useFocusScroll(focus: CompanyFocus | null) {
  useEffect(() => {
    if (!focus) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const node = document.getElementById(companyAnchor(focus));
        if (!node) return;
        const bar = document.querySelector("[data-nav-bar]")?.getBoundingClientRect().height ?? 0;
        window.scrollTo({ top: Math.max(0, node.getBoundingClientRect().top + window.scrollY - bar - 12) });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [focus]);
}

/**
 * «Компания» on the phone (D-244): one list instead of the four tiles of D-85. On top — the
 * sections that have no tab of their own; below — every rule of the company, each a closed section
 * that says its value, in three groups named by what the person is after: how the company looks,
 * by what rules it works, how it hears a voice. Nothing hides behind a tab, so a rule is found by
 * reading down. Edits live in the draft above the list; a section saves itself.
 * The secretary gets the same list without the director's own rules (D-104).
 */
export function CompanyScreen({
  director,
  devTools = false,
  lab = false,
  focus = null,
}: {
  director: boolean;
  devTools?: boolean;
  lab?: boolean;
  focus?: CompanyFocus | null;
}) {
  useFocusScroll(focus);
  return (
    <SettingsDraftProvider>
      <CompanyGroupBlock id="sections" title="Разделы" first>
        <CompanySectionRows director={director} />
      </CompanyGroupBlock>

      <CompanyGroupBlock id="look" title="Вид">
        <Item id="company" focus={focus}>
          <CompanyForm />
        </Item>
        <Rule id="mascot" focus={focus}>
          <MascotSection />
        </Rule>
      </CompanyGroupBlock>

      <CompanyGroupBlock id="rules" title="Правила">
        <Rule id="window" focus={focus}>
          <WindowSection />
        </Rule>
        {/* the employees' morning brief (D-191) and the daily report (D-152) are the director's policy */}
        {director ? (
          <Rule id="brief" focus={focus}>
            <MorningBriefSection />
          </Rule>
        ) : null}
        {director ? (
          <Rule id="report" focus={focus}>
            <DailyReportSection />
          </Rule>
        ) : null}
        <Rule id="points" focus={focus}>
          <PointsSection />
        </Rule>
        <Rule id="secretary" focus={focus}>
          <SecretarySection />
        </Rule>
      </CompanyGroupBlock>

      <CompanyGroupBlock id="voice" title="Голос и ИИ">
        {/* the names people are called by and the company's words — one screen of its own (D-111) */}
        <Rule id="dictionary" focus={focus}>
          <DictionarySection />
        </Rule>
        <Rule id="stt" focus={focus}>
          {/* the paid model choices are the developers' (settings.dev_tools): a client sees their values */}
          <SttSection devTools={devTools} />
        </Rule>
        <Rule id="parser" focus={focus}>
          <ParserSection devTools={devTools} />
        </Rule>
        <Rule id="conventions" focus={focus}>
          <ConventionsSection />
        </Rule>
        <Rule id="retention" focus={focus}>
          <VoiceRetentionSection />
        </Rule>
      </CompanyGroupBlock>

      {/* the developers' tools stand last: a client never has them, and nothing above moves for them */}
      {devTools || lab ? (
        <CompanyGroupBlock id="dev" title="Разработчикам">
          <RowGroup>
            {lab ? <Row icon={<SparkIcon />} title="Лаборатория" sub="Модели, парсер, стоимость" href="/lab" /> : null}
            {director && devTools ? <Row icon={<TableIcon />} title="Данные" sub="Таблицы как есть" href="/admin" /> : null}
          </RowGroup>
        </CompanyGroupBlock>
      ) : null}
    </SettingsDraftProvider>
  );
}

/**
 * «Компания» before the server has drawn it: the sections' rows as they will stand for the role
 * the layout already knows, then the closed rules of each group, grey.
 */
export function CompanyBonesForRole() {
  const director = useTabRole() === "director";
  const counts = companyRuleCounts(director);
  return (
    <>
      <CompanyGroupBlock id="sections" title="Разделы" first>
        <CompanySectionRows director={director} />
      </CompanyGroupBlock>
      <CompanyGroupBlock id="look" title="Вид">
        <SettingsSectionsBone count={counts.look} grow={false} />
      </CompanyGroupBlock>
      <CompanyGroupBlock id="rules" title="Правила">
        <SettingsSectionsBone count={counts.rules} grow={false} />
      </CompanyGroupBlock>
      <CompanyGroupBlock id="voice" title="Голос и ИИ">
        <SettingsSectionsBone count={counts.voice} grow={false} />
      </CompanyGroupBlock>
    </>
  );
}
