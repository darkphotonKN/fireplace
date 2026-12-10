/** A plan drawing's address, `/plan/<planId>/d/<itemId>` (FS-KP5R3 R51). */
const PLAN_DRAWING_PATH = /^\/plan\/[^/]+\/d\/[^/]+\/?$/

/** Whether `pathname` is a plan drawing's page: full screen, over none of the plan's blocks (R51). */
export function isPlanDrawingPath(pathname: string): boolean {
  return PLAN_DRAWING_PATH.test(pathname)
}
