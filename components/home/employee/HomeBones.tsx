import { Bone, SkeletonGroup } from "@/components/ui/Skeleton";

/**
 * The home dashboard before its data (D-264, D-122). No hooks and nothing of the client here: the
 * route's `loading.tsx` draws these through `FeedSkeleton`, and the block itself while its
 * orders are read — the same boxes both times, so nothing moves between the tap and the data.
 */

/**
 * The work block before its data: the boxes of the main deed, the numbers and the week. How tall
 * the main deed is only the data knows, so the screen may lengthen from here (`grow`).
 */
export function WorkBones() {
  return (
    <SkeletonGroup className="flex flex-col gap-3" grow>
      <div className="rounded-[24px] border border-border bg-surface p-4" data-testid="home-bones-hero">
        <div className="flex items-center gap-3">
          <Bone w={44} h={44} className="shrink-0 !rounded-[14px]" />
          <div className="flex flex-1 flex-col gap-2">
            <Bone h={12} w={120} />
            <Bone h={18} w={170} />
          </div>
        </div>
        <Bone h={26} w="82%" className="mt-4" />
        <Bone h={16} w="46%" className="mt-2" />
        <Bone h={60} className="mt-6 !rounded-[16px]" />
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Bone h={48} className="!rounded-[14px]" />
          <Bone h={48} className="!rounded-[14px]" />
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,124fr)_minmax(0,225fr)] gap-3">
        <Bone h={160} className="!rounded-[24px]" />
        <div className="grid grid-cols-2 gap-3">
          <Bone h={68} className="col-span-2 !rounded-[22px]" />
          <Bone h={80} className="!rounded-[22px]" />
          <Bone h={80} className="!rounded-[22px]" />
        </div>
      </div>
      <Bone h={74} className="!rounded-[24px]" />
    </SkeletonGroup>
  );
}

/**
 * The whole home tab before anything is known, the person included: the room of the words on top
 * (a small line of greeting, a large line of the day's state — the box of `Verdict pending`) and
 * the work block under it, inside the paddings of `EmployeeHome`.
 */
export function HomeBones() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-3 px-4 pb-6 pt-2" data-testid="home-bones">
      {/* the room of the words: the greeting's line, two large lines and the quiet one under them (`Verdict steady`) */}
      <div className="min-h-[112px]" data-testid="home-bones-verdict">
        <SkeletonGroup className="px-1">
          {/* 18 px of the greeting's line, 6 px, 31 px of the large line */}
          <Bone h={12} w={150} className="mt-[3px]" />
          <Bone h={22} w="64%" className="mt-[13px] mb-[5px]" />
        </SkeletonGroup>
      </div>
      <WorkBones />
    </main>
  );
}
