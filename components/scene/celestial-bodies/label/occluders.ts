import { useEffect, type RefObject } from "react";
import type { Object3D } from "three";

/**
 * Bodies big enough on screen to hide a label behind them: the Sun and the
 * planets, as in the legacy. A module-level set rather than context, since the
 * labels read it every frame and there is only one scene.
 */
export interface Occluder {
  /** The body's own id, so its label is never dimmed by its own disc. */
  id: string;
  object: RefObject<Object3D | null>;
  /** World-space radius. */
  radius: number;
}

export const occluders = new Set<Occluder>();

export function useOccluder(
  id: string,
  object: RefObject<Object3D | null>,
  radius: number,
  enabled = true
) {
  useEffect(() => {
    if (!enabled) return;

    const occluder = { id, object, radius };
    occluders.add(occluder);

    return () => {
      occluders.delete(occluder);
    };
  }, [id, object, radius, enabled]);
}
