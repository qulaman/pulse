import { Bone, SkeletonGroup } from "@/components/ui/Skeleton";

/**
 * The head's home while the department's work is on its way (D-122): the screen down to its first
 * block of data in the same geometry — the line of the verdict, the row of his moves, the one row of
 * four tiles (the columns of `TeamTiles`), the folded rows under it (the deadlines near, the reports, the people, his own work) —
 * so nothing jumps when the numbers come.
 */
export function HeadHomeSkeleton() {
  return (
    <main className="flex flex-1 flex-col gap-3 px-4 pb-[var(--tabbar-space)] pt-3" data-testid="home-head-skeleton">
      <SkeletonGroup className="flex flex-col gap-3">
        <div className="min-h-[59px] px-1 pt-1">
          {/* 18 px of the quiet line, 6 px, 31 px of the large one */}
          <Bone h={12} w={150} className="mt-[3px]" />
          <Bone h={22} w="64%" className="mt-[13px] mb-[5px]" />
        </div>
        <div className="flex gap-3">
          <Bone h={52} className="flex-1 !rounded-[16px]" />
          <Bone h={52} w={150} className="!rounded-[16px]" />
        </div>
        <div className="grid grid-cols-[minmax(0,1.03fr)_minmax(0,1.02fr)_minmax(0,0.85fr)_minmax(0,1.1fr)] gap-1.5">
          {Array.from({ length: 4 }, (_, index) => (
            <Bone key={index} h={80} className="!rounded-[18px]" />
          ))}
        </div>
        {Array.from({ length: 4 }, (_, index) => (
          <Bone key={index} h={60} className="!rounded-[22px]" />
        ))}
      </SkeletonGroup>
    </main>
  );
}
