import { Bone, SkeletonGroup } from "@/components/ui/Skeleton";

import s from "@/components/ui/device/device.module.css";
import { PageHead } from "@/components/ui/PageHead";

/**
 * The remote before its state arrives: the same blocks in the same places, grey where the words and the pictures
 * will be (DESIGN §2 «Скелетоны») — «Стена сейчас», the six scene tiles, two rows of people. Used by the route's
 * loading.tsx and by the page while `tv_state` and the people are in flight, so the picture never changes between
 * the press and the data.
 */
export function RemoteSkeleton() {
  return (
    <SkeletonGroup className={`${s.body} mx-auto mt-3 w-full max-w-[420px]`}>
      {/* «Стена сейчас»: the picture of the wall, then the receipt, what is on the wall, what is next */}
      <div className={s.lcd}>
        <div className="flex items-start gap-3">
          <Bone h={74} w={132} className="shrink-0 rounded-[10px]" />
          <div className="min-w-0 flex-1">
            <div className="flex h-[18px] items-center">
              <Bone h={13} w={80} />
            </div>
            <div className="mt-0.5 flex h-[22px] items-center">
              <Bone h={17} w={150} />
            </div>
            <div className="mt-0.5 flex h-[18px] items-center">
              <Bone h={13} w={120} />
            </div>
          </div>
        </div>
      </div>
      {/* the scenes: three across, two rows, the round last */}
      <div className={s.seam} />
      <Bone h={14} w={80} className="ml-1 mt-[2px]" />
      <div className="mt-2 grid grid-cols-3 gap-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Bone key={i} h={108} className="rounded-[16px]" />
        ))}
      </div>
      {/* the people: four across */}
      <div className={s.seam} />
      <Bone h={14} w={110} className="ml-1 mt-[2px]" />
      <div className={`${s.pad} mt-2`}>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <Bone key={i} h={76} className="rounded-[16px]" />
        ))}
      </div>
    </SkeletonGroup>
  );
}

/** The whole `/screen` page while loading: header, remote, the channel list. */
export function ScreenPageSkeleton() {
  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-36">
      <PageHead title="Экран в кабинете" tone="muted" />
      <RemoteSkeleton />
    </main>
  );
}
