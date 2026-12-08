import { Bone, SkeletonGroup } from "@/components/ui/Skeleton";

/**
 * The head's home while the department's work is on its way (D-122): the screen down to its first
 * block of data in the same geometry — the line of the verdict, the row of his moves, the two rows of
 * tiles, the card of signals, the people — so nothing jumps when the numbers come.
 */
export function HeadHomeSkeleton() {
  return (
    <main className="flex flex-1 flex-col gap-3 px-4 pb-[var(--tabbar-space)] pt-3" data-testid="home-head-skeleton">
      <SkeletonGroup className="flex flex-col gap-3">
        <div className="min-h-[63px] px-1 pb-1 pt-1">
          {/* 18 px of the quiet line, 6 px, 31 px of the large one */}
          <Bone h={12} w={150} className="mt-[3px]" />
          <Bone h={22} w="64%" className="mt-[13px] mb-[5px]" />
        </div>
        <div className="flex gap-3">
          <Bone h={52} className="flex-1 !rounded-[16px]" />
          <Bone h={52} w={150} className="!rounded-[16px]" />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Bone h={80} className="!rounded-[22px]" />
          <Bone h={80} className="!rounded-[22px]" />
          <Bone h={80} className="!rounded-[22px]" />
          <Bone h={80} className="col-span-2 !rounded-[22px]" />
          <Bone h={80} className="!rounded-[22px]" />
        </div>
        <Bone h={124} className="!rounded-[24px]" />
        <Bone h={13} w={110} className="ml-1 mt-2" />
        <div className="grid grid-cols-4 gap-y-2 pt-1">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex flex-col items-center gap-1.5">
              <Bone round w={52} h={52} className="m-[7px]" />
              <Bone h={11} w={44} />
            </div>
          ))}
        </div>
      </SkeletonGroup>
    </main>
  );
}
