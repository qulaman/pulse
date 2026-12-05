"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { PulseMark } from "@/components/brand/PulseMark";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { StillLogo } from "@/components/ui/StillLogo";
import { useCalendar } from "@/lib/calendar/queries";
import { todayCount } from "@/lib/calendar/agenda";
import { pendingInvites } from "@/lib/calendar/invites";
import { DeskIcon, type DeskIconName } from "@/components/desk/ui/icons";
import { Tooltip } from "@/components/desk/ui/Tooltip";
import { TONE_VAR, type Tone } from "@/components/desk/ui/tone";
import { useDeskScope } from "@/components/desk/DeskScope";
import { DESK_PROFILE, DESK_PROFILE_KEY, deskNavActive, deskNavFor, prefetchInFull, type DeskBadge, type DeskRole } from "@/lib/desk/routes";
import { useUncheckedReportsCount } from "@/lib/daily-report/review";
import { activeCount, useErrands } from "@/lib/errands/queries";
import { afterHydration } from "@/lib/offline/persist";
import { useOpenDisputes } from "@/lib/points/game";
import { ordersWaiting } from "@/lib/shop/format";
import { useOrders } from "@/lib/shop/queries";
import { useDeskOwnBoard } from "@/components/desk/tasks/useDeskDepartments";
import { inboxCounts, inboxOf, useFreshTaskCount, useMe } from "@/lib/tasks/queries";
import { useNow } from "@/lib/useNow";
import { useVisits } from "@/lib/visits/queries";
import { awaitingDirector } from "@/lib/visits/text";

export type DeskBrand = { name: string; logoUrl: string | null; pointsEnabled: boolean };

/** Asked once the screen has hydrated, like the tab bar's counts (D-143): no data the server never had. */
export function useSettled(): boolean {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    let gone = false;
    void afterHydration().then(() => {
      if (!gone) setSettled(true);
    });
    return () => {
      gone = true;
    };
  }, []);
  return settled;
}

export type DeskBadges = { counts: Partial<Record<DeskBadge, number>>; tones: Partial<Record<DeskBadge, Tone>> };

/**
 * The counts on the side navigation — the same queries as the phone's tab bar and orbs, so a
 * number never disagrees with the list behind it (D-153 §3): «Задачи» — everything waiting for
 * the director (danger with an overdue one, warn otherwise), «Заявки» — open errands and, for the
 * director, visitors waiting for an answer; for the secretary — requests nobody has taken yet,
 * «Календарь» — the invitations waiting for this person's «Буду / Не смогу», lit, as the phone's
 * ball calls (D-180), otherwise today's meetings still ahead, quiet; «Рейтинг» — the minuses people
 * dispute, «Магазин» — the orders to hand out (D-215: each waits in its own section, so «Сегодня»
 * carries no count). The same counts name the browser tab (DeskShell).
 */
function useDeskBadges(role: DeskRole): DeskBadges {
  const me = useMe().data;
  const settled = useSettled();
  const director = role === "director";
  const { pointsEnabled } = useDeskScope();
  const game = director && pointsEnabled && settled;
  const disputes = useOpenDisputes(game);
  const orders = useOrders(game);
  // the director's own lane (CONTRACT §4): a department's hand-in is its head's — but for a branch
  // with no head all the way up, whose work waits for him (`useDeskOwnBoard`, D-224)
  const { own } = useDeskOwnBoard(me, director && settled);
  // the minute's clock, not the last change of the rows: a deadline that passes with the board
  // unchanged still turns its task overdue in the count (D-255)
  const now = useNow();
  const inbox = useMemo(() => ({ data: own ? inboxOf(own, now, me?.userId ?? "") : undefined }), [own, now, me?.userId]);
  // a head (D-229): his «Задачи» number is his phone's «Дела» one — his own orders waiting for his
  // move and his department's work waiting for his decision, one sum already (`useFreshTaskCount`
  // adds the decisions for a head); his «Сегодня» carries none, as the director's (D-245)
  const head = role === "manager";
  const fresh = useFreshTaskCount(head && settled ? me?.userId : undefined);
  const errands = useErrands(settled && !head);
  const visits = useVisits(director && settled);
  // a head's «Календарь» (D-245): his meetings, as a participant reads them (RLS)
  const calendar = useCalendar(settled);
  const myId = me?.userId;
  return useMemo(() => {
    const ask = head ? null : inbox.data ? inboxCounts(inbox.data) : null;
    // an invitation that waits for my answer calls; with none, the day's meetings are only counted
    const owed = calendar.data && myId ? pendingInvites(calendar.data, myId, now).length : 0;
    const meetings = owed > 0 ? owed : calendar.data ? todayCount(calendar.data, now) : 0;
    if (head) return { counts: { tasks: fresh.data ?? 0, calendar: meetings }, tones: { tasks: "warn", calendar: owed > 0 ? "warn" : "muted" } };
    const open = director
      ? activeCount(errands.data) + awaitingDirector(visits.data ?? []).length
      : (errands.data ?? []).filter((errand) => errand.status === "sent").length;
    return {
      counts: {
        tasks: ask?.total ?? 0,
        rating: game ? (disputes.data?.length ?? 0) : 0,
        shop: game ? ordersWaiting(orders.data ?? [], myId).length : 0,
        errands: open,
        calendar: meetings,
      },
      tones: { tasks: ask && ask.overdue > 0 ? "danger" : "warn", errands: "accent", calendar: owed > 0 ? "warn" : "muted", rating: "warn", shop: "warn" },
    };
  }, [calendar.data, director, disputes.data, errands.data, game, inbox.data, myId, now, orders.data, visits.data, head, fresh.data]);
}

const BadgesContext = createContext<DeskBadges | null>(null);

/**
 * The counts read once for the whole frame (D-255): the side navigation and the tab's title and dot
 * (DeskShell's signals) answer to the same figures, so they are asked once and handed down.
 */
export function DeskBadgesScope({ role, children }: { role: DeskRole; children: ReactNode }) {
  const badges = useDeskBadges(role);
  return <BadgesContext.Provider value={badges}>{children}</BadgesContext.Provider>;
}

/** The frame's counts (`DeskBadgesScope`); throws outside it. */
export function useDeskBadgeCounts(): DeskBadges {
  const badges = useContext(BadgesContext);
  if (!badges) throw new Error("useDeskBadgeCounts outside DeskBadgesScope");
  return badges;
}

/** Each section's own sign (D-214): beside the name in the wide navigation, alone when folded. */
const ICON: Record<string, DeskIconName> = {
  "/desk/today": "today",
  "/desk/tasks": "tasks",
  "/desk/inbox": "inbox",
  "/desk/team": "team",
  "/desk/errands": "errands",
  "/desk/ether": "ether",
  "/desk/reports": "reports",
  "/desk/calendar": "calendar",
  "/desk/notes": "notes",
  "/desk/boards": "boards",
  "/desk/screen": "screen",
  "/desk/settings": "settings",
  "/desk/rating": "rating",
  "/desk/shop": "shop",
  [DESK_PROFILE]: "profile",
};

function NavIcon({ href }: { href: string }) {
  return <DeskIcon name={ICON[href] ?? "today"} size={18} />;
}

/**
 * The chosen section's plate (D-171): one element that glides from the section left to the one
 * chosen, on a spring without overshoot.
 */
const NAV_GLIDE = { type: "spring", stiffness: 520, damping: 42, mass: 0.8 } as const;

/** A count is a number on the binding; only something overdue takes the red pencil; a quiet one is grey (D-198). */
function badgeColors(tone: Tone | undefined, quiet = false) {
  if (quiet) return { color: "var(--ink-3, var(--text-muted))" };
  return tone === "danger" ? { background: TONE_VAR.danger, color: "#fff" } : { color: "inherit" };
}

/**
 * «Отчёты» — the director's reports not checked yet over the last week (D-198): a grey number, never
 * red; a report waiting is no alarm. Asked once the screen has hydrated, the director's only.
 */
function useUncheckedBadge(role: DeskRole): number | undefined {
  const me = useMe().data;
  const settled = useSettled();
  return useUncheckedReportsCount(me?.companyId, role === "director" && settled);
}

function NavLink({
  href,
  label,
  count,
  tone,
  quiet = false,
  active,
  chord,
  folded,
  full = false,
}: {
  href: string;
  label: string;
  count?: number;
  tone?: Tone;
  /** The number is grey: something to look at, not something wrong. */
  quiet?: boolean;
  active: boolean;
  chord?: string;
  folded: boolean;
  /** prefetched in full on sight — a section opened all day (D-255); else only its loading frame */
  full?: boolean;
}) {
  // a count that grows rolls up to its new figure; past 99 it is said as «99+», standing still
  const shown = count ? count > 99 ? "99+" : <RollingNumber value={count} /> : null;
  return (
    <Tooltip label={label} keys={chord ? ["G", chord] : undefined} side="right" className="flex w-full">
      <Link
        href={href}
        prefetch={full ? true : null}
        aria-current={active ? "page" : undefined}
        aria-label={count ? `${label}, ${count}` : label}
        data-chord={chord}
        // an icon beside every name and a plate that glides to the chosen one (graphite.css, D-171)
        className={`desk-focus desk-nav-link group relative flex w-full items-center leading-5 ${folded ? "justify-center px-0" : "gap-2.5 pl-2.5 pr-3.5"}`}
      >
        {active ? <motion.span layoutId="desk-nav-active" aria-hidden className="desk-nav-active" transition={NAV_GLIDE} /> : null}
        <span className="desk-nav-icon relative z-[1] inline-flex shrink-0">
          <NavIcon href={href} />
          {folded && shown ? (
            <span className="nums absolute -right-2.5 -top-2 min-w-[16px] text-center text-[11px] leading-[15px]" style={badgeColors(tone, quiet)} data-testid="nav-badge" data-tone={quiet ? "quiet" : tone}>
              {shown}
            </span>
          ) : null}
        </span>
        {folded ? null : <span className="relative z-[1] min-w-0 flex-1 truncate">{label}</span>}
        {!folded && shown ? (
          <span className="nums relative z-[1] text-center" style={badgeColors(tone, quiet)} data-testid="nav-badge" data-tone={quiet ? "quiet" : tone}>
            {shown}
          </span>
        ) : null}
      </Link>
    </Tooltip>
  );
}

function FoldIcon({ folded }: { folded: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M9.5 4.5v15" />
      <path d={folded ? "M13.5 10l2 2-2 2" : "M16 10l-2 2 2 2"} />
    </svg>
  );
}

/** The product's mark without its name — the folded navigation's head and foot: the dot in a ring, as in the wordmark. */
function PulseGlyphMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-label="Pulse" role="img">
      <circle cx="12" cy="12" r="8" fill="none" stroke="var(--accent)" strokeWidth="2.6" />
      <circle cx="12" cy="12" r="3.1" fill="var(--accent)" />
    </svg>
  );
}

/**
 * The desk's side navigation (D-153 §3): the client on top, in the middle of the binding — the logo
 * and the company's name under it, whole: a long one takes a second line, never cut to
 * «West Arlan …» (D-220); with no logo the name alone; the role's sections with their counts in
 * the tone of the move; the product's own mark — the dot in a ring and the word — at the foot
 * under «Профиль» (D-44: the product's identity comes first). Every section answers to «G» and
 * its letter and says so under the mouse; `folded` — icons only, 64 px: the logo small and alone,
 * the counts on their corners and the names in the hints (D-154 wave 3; «[» or the button at the
 * foot).
 */
export function SideNav({ role, brand, folded = false, onToggle }: { role: DeskRole; brand: DeskBrand; folded?: boolean; onToggle?: () => void }) {
  const pathname = usePathname();
  const { pointsEnabled } = useDeskScope();
  // «Рейтинг» and «Магазин» are listed only while the company plays for points (D-215)
  const items = deskNavFor(role, pointsEnabled);
  const badges = useDeskBadgeCounts();
  const unchecked = useUncheckedBadge(role);
  const active = deskNavActive(pathname, role);
  const logo = brand.logoUrl;
  const named = !logo && brand.name !== "Pulse";
  const foldLabel = folded ? "Развернуть навигацию" : "Свернуть навигацию";

  return (
    <nav aria-label="Разделы" data-folded={folded ? "" : undefined} className="desk-nav flex min-h-0 flex-col">
      <div
        data-testid="desk-nav-brand"
        className={`flex shrink-0 flex-col items-center ${folded ? "mb-5 h-8 justify-center" : "mb-4 min-h-8 justify-center gap-2 px-2 pt-1 text-center"}`}
        title={brand.name}
      >
        {logo ? (
          <>
            {/* a still frame of the client's logo: an animated one would keep the main thread awake (В-9, D-155);
                `block` — the empty frame holds the logo's height until the picture comes */}
            <StillLogo src={logo} alt={brand.name} className={folded ? "block h-5 max-w-[44px] object-contain" : "block h-9 max-w-[176px] object-contain"} />
            {folded ? null : <span className="line-clamp-2 max-w-full text-balance break-words text-[13px] font-medium leading-4 text-muted">{brand.name}</span>}
          </>
        ) : named ? (
          <span className={`font-display text-[16px] font-semibold leading-5 tracking-[-0.02em] ${folded ? "" : "line-clamp-2 max-w-full text-balance break-words"}`}>
            {folded ? brand.name.slice(0, 1) : brand.name}
          </span>
        ) : folded ? (
          <PulseGlyphMark />
        ) : (
          <PulseMark sign="ring" />
        )}
      </div>
      <ul className="no-bar flex min-h-0 flex-col overflow-y-auto">
        {items.map((item, index) => (
          // a new group starts with air above it (graphite.css)
          <li key={item.href} data-group-start={index > 0 && items[index - 1].group !== item.group ? "" : undefined}>
            <NavLink
              href={item.href}
              label={item.label}
              count={item.badge ? badges.counts[item.badge] : item.href === "/desk/reports" ? unchecked : undefined}
              tone={item.badge ? badges.tones[item.badge] : undefined}
              quiet={!item.badge && item.href === "/desk/reports"}
              active={active === item.href}
              chord={item.key}
              folded={folded}
              full={prefetchInFull(item.href, role)}
            />
          </li>
        ))}
      </ul>
      <div className="desk-nav-foot mt-auto flex flex-col gap-2 border-t pt-3">
        <NavLink href={DESK_PROFILE} label="Профиль" active={active === DESK_PROFILE} chord={DESK_PROFILE_KEY} folded={folded} />
        <div className={`flex items-center ${folded ? "flex-col gap-2" : "justify-between pl-3"}`}>
          {logo || named ? <span className="opacity-50">{folded ? <PulseGlyphMark /> : <PulseMark sign="ring" />}</span> : <span aria-hidden />}
          {onToggle ? (
            <Tooltip label={foldLabel} keys={["["]} side={folded ? "right" : "top"}>
              <button
                type="button"
                onClick={onToggle}
                aria-label={foldLabel}
                aria-pressed={folded}
                data-testid="desk-nav-fold"
                className="desk-focus flex h-8 w-8 items-center justify-center rounded-[8px] text-muted transition-colors duration-[140ms] hover:bg-surface-2 hover:text-text"
              >
                <FoldIcon folded={folded} />
              </button>
            </Tooltip>
          ) : null}
        </div>
      </div>
    </nav>
  );
}
