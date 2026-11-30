"use client";

import { shortName } from "@/lib/people/names";
import { placeWords, type Place } from "@/lib/people/place";

/**
 * «Продажи › Опт · подчиняется: Марат А.» — where a person stands (A-10, D-221). In a row (`fit`) it
 * keeps one line: the department gives way first, whom the person answers to is always read whole;
 * in a card it wraps.
 */
export function PlaceLine({ place, fit = false, className = "" }: { place: Place; fit?: boolean; className?: string }) {
  const { where, boss } = placeWords(place, shortName);
  if (!fit) {
    return (
      <span className={className} data-testid="person-place">
        {where} · {boss}
      </span>
    );
  }
  return (
    <span className={`flex min-w-0 ${className}`} data-testid="person-place" title={`${where} · ${boss}`}>
      <span className="min-w-0 truncate">{where}</span>
      <span className="shrink-0 whitespace-pre"> · {boss}</span>
    </span>
  );
}
