import { cn } from "@/lib/utils";
import { STAGE_TONE } from "../domain/labels";
import type { PipelineStage } from "../types";

/** Bolinha da coluna: a cor escolhida pelo administrador ou, sem cor, a do tipo. */
export function StageDot({ stage, className }: { stage: Pick<PipelineStage, "stage_type" | "color">; className?: string }) {
  return (
    <span aria-hidden className={cn("size-2 shrink-0 rounded-full", !stage.color && STAGE_TONE[stage.stage_type].dot, className)}
      style={stage.color ? { backgroundColor: stage.color } : undefined} />
  );
}
