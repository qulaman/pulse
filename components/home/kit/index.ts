/**
 * The home dashboard's kit (D-264) — the shared language of the employee's and the head's home:
 * cards of a state, large signs, tiles with large numbers, the deadline card with its countdown
 * and bar, the ring of the day, the week, large buttons, the words on top, the entrance cascade and
 * the family of moves (arrive, leave, glide, the receipt, the stamp). The pure rules
 * behind them live in `lib/home/`. What a home gives the hand and the ear is one rule in `./feel`
 * (imported by its path: the skeletons take this index and need none of it).
 */
export { HomeIcon, HOME_ICON_NAMES, type HomeIconName } from "./icons";
export { ActionButton, ActionLink, Badge, Burst, CardHead, KeyLook, Kicker, LineRow, Meter, Quote, Receipt, Ring, RollNumber, SectionHead, StatTile, ToneCard, type BadgeLook, type CardWeight, type KeyStrength } from "./parts";
export { Follow, Glide, GlideGroup, GlideList, Rise, useStamps, useStand, type StampLook } from "./motion";
export { Fold, FoldRow } from "./fold";
export { forgetHome, keepHome, keptHome, useOpen, usePick } from "./memory";
export { Countdown, DeadlineCard, DueLine, TimeBar, TimeFoot, TimeLeft, turnAttrs, useTurn } from "./time";
export { DayRing, WeekStrip } from "./day";
export { NEWS_MS, RestMark, Verdict, type VerdictNews, type VerdictPart } from "./Verdict";
