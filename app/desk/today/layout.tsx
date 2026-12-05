import { guardDesk } from "@/lib/desk/guard";

// «Сегодня»'s own sheets: the requests' tiles and the remote of its «Заявки» (errands, errands-pult),
// the roll call of the day's reports (reports-day), the page as a grid of zones (D-196, D-250) — the
// keypad, «Эфир» and the day's feed own a file each. The desk's shared sheets come first (app/desk/layout.tsx).
import "../errands.css";
import "../errands-pult.css";
import "../reports-day.css";
import "../today.css";
import "../today-band.css";
import "../today-line.css";
import "../today-work.css";
import "../today-figures.css";
import "../today-pult.css";
import "../today-ether.css";
import "../today-feed.css";
import "../today-people.css";

/** «Сегодня» — the director's and a head's own (D-245): the server turns any other role home before the section is drawn (D-229). */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/today");
  return children;
}
