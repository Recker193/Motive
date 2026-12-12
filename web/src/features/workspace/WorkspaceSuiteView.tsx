import { lazy, Suspense } from "react";
import { PageLoading } from "@/components/ui";
import type { AppId } from "@/suite/types";

const SuiteApp = lazy(() => import("@/SuiteApp"));

export function WorkspaceSuiteView({ initialMode }: { initialMode: AppId }) {
  return (
    <Suspense fallback={<PageLoading label="Loading studio..." />}>
      <SuiteApp key={initialMode} embedded initialMode={initialMode} />
    </Suspense>
  );
}
