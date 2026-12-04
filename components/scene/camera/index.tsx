"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type FunctionComponent,
  type RefObject,
} from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { MathUtils, PerspectiveCamera, Vector2, Vector3 } from "three";
import { lerp } from "@/lib/math";
import { useSceneControls } from "@/contexts/SceneControls";

/** Distance limits in scene units (1000 units = 1 AU). */
export const CAMERA_LIMITS = {
  min: 24,
  max: 3_000_000,
};

/** Near/far planes. Needs the Canvas's logarithmic depth buffer; see README. */
export const CAMERA_CLIP = {
  near: 0.01,
  far: CAMERA_LIMITS.max + 5_000_000,
};

export const DEFAULT_CAMERA_POSITION = new Vector3(10_000, 5_000, 0);

/** Where the splash frames the system from. */
export const LANDING_CAMERA_POSITION = new Vector3(0, 1_500, 4_000);

/** Per-frame easing toward a target. Matches the legacy's cameraTarget.alpha. */
const FOLLOW_EASING = 0.036;

/** After the bodies move, before the compositor draws. See README. */
export const CAMERA_PRIORITY = 0.5;

/** Midpoint of the object's near/far framing range. */
const DEFAULT_TARGET_ZOOM = 0.5;

/** Viewing distance as a multiple of the target's framing radius. */
const FRAMING = {
  object: {
    desktop: { min: 3, max: 8 },
    mobile: { min: 5, max: 15 },
  },
  orbit: {
    desktop: { min: 2, max: 10 },
    mobile: { min: 5, max: 15 },
  },
};

/**
 * Sideways shift of a framing, in framing radii along the camera's own axes,
 * so the body or orbit clears the detail panel. The legacy's `offsetObject`
 * and `offsetOrbit`. See README.
 */
const FRAMING_OFFSET = {
  object: {
    desktop: new Vector2(-1, 0),
    mobile: new Vector2(0, -1.5),
  },
  orbit: {
    desktop: new Vector2(-1, 0),
    mobile: new Vector2(0, -1),
  },
};

const MOBILE_MAX_WIDTH = 768;

/** Below this distance from the target, user control is handed back. */
const ARRIVAL_THRESHOLD = 0.5;

/** The pivot with nothing selected: the Sun, at the origin. */
const HOME = new Vector3(0, 0, 0);

/** Scene units per frame of held zoom, ramped by distance. */
const ZOOM_SPEED = { min: 1, max: 500 };
const ZOOM_RAMP = 10_000;

/** The recentre glide, and the distance at which it is done. */
const RECENTER_EASING = 0.08;
const RECENTER_THRESHOLD = 1;
/** Done recentring on a body within this fraction of the viewing distance. */
const RECENTER_TOLERANCE = 0.01;

/** Recentring on a body views it from here, as the default view does the Sun. */
const DEFAULT_DIRECTION = DEFAULT_CAMERA_POSITION.clone().sub(HOME).normalize();

export interface CameraTarget {
  /** Live world position. Written every frame by the focused body. */
  position: Vector3;
  /** Framing radius in scene units: the body's own, or its orbit's. */
  radius: number;
  /** Fly up to the body itself, or stand back to show its whole orbit. */
  framing: "object" | "orbit";
}

export interface CameraProps {
  /**
   * Target to follow, or null to return to free orbit. A ref rather than a
   * value because the body is moving: the camera needs its position this
   * frame, not the one from the last React render.
   */
  targetRef?: RefObject<CameraTarget | null>;
  enabled?: boolean;
  /** From `zoomAllowed`; covers the buttons, the wheel and pinch alike. */
  zoomable?: boolean;
}

/** Zoom speed at the camera's current distance. */
const zoomStep = (distance: number): number =>
  lerp(
    ZOOM_SPEED.min,
    ZOOM_SPEED.max,
    Math.min(Math.max(distance / ZOOM_RAMP, 0), 1)
  );

/** Below this many scene units the shift is dropped rather than eased. */
const SHIFT_EPSILON = 0.01;

/**
 * Shifts the view as if the camera had moved `shift` scene units along its own
 * x/y axes, measured at the pivot's depth. A lens shift rather than a real move
 * -- see README, "Framings are shifted off the panel".
 */
const applyShift = (
  camera: PerspectiveCamera,
  pivot: Vector3,
  shift: Vector2,
  size: { width: number; height: number }
): void => {
  if (shift.lengthSq() < SHIFT_EPSILON ** 2) {
    shift.set(0, 0);
    if (camera.view?.enabled) camera.clearViewOffset();
    return;
  }

  const halfHeight =
    camera.position.distanceTo(pivot) *
    Math.tan(MathUtils.degToRad(camera.fov / 2));
  const halfWidth = halfHeight * camera.aspect;

  camera.setViewOffset(
    size.width,
    size.height,
    (shift.x / halfWidth) * (size.width / 2),
    (-shift.y / halfHeight) * (size.height / 2),
    size.width,
    size.height
  );
};

/** drei only updates the controls while they are enabled -- see README. */
const driveControls = (controls: OrbitControlsImpl): void => {
  if (!controls.enabled) controls.update();
};

const Camera: FunctionComponent<CameraProps> = ({
  targetRef,
  enabled = true,
  zoomable = true,
}) => {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const { zoomRef, recenterRef, recenterRequest, landing } = useSceneControls();

  /** The flight out of the splash happens once per visit. */
  const hasLeftLanding = useRef(!landing);

  const offset = useMemo(() => new Vector3(), []);

  /** Shift applied to the view, as a share of the viewing distance, eased. */
  const appliedShift = useMemo(() => new Vector2(), []);
  const desiredShift = useMemo(() => new Vector2(), []);
  /** `appliedShift` in scene units, for this frame. */
  const scaledShift = useMemo(() => new Vector2(), []);

  /** Whether this target has had its distance ceiling collapsed. See README. */
  const framedTarget = useRef<CameraTarget | null>(null);

  /** The arrived orbit framing's limits are open to the reader's zoom. */
  const zoomFree = useRef(false);
  const desiredOffset = useMemo(() => new Vector3(), []);
  const pivotBefore = useMemo(() => new Vector3(), []);

  // A layout effect, not an effect: see README, "The first frame".
  useLayoutEffect(() => {
    camera.position.copy(
      landing ? LANDING_CAMERA_POSITION : DEFAULT_CAMERA_POSITION
    );
    camera.updateProjectionMatrix();
    // Mount only: `landing` changing later is the flight below, not a jump.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera]);

  // Committed with the target it is meant for -- see README, "Recentre".
  useLayoutEffect(() => {
    if (recenterRequest > 0) recenterRef.current = true;
  }, [recenterRequest, recenterRef]);

  useEffect(() => {
    if (landing || hasLeftLanding.current) return;
    hasLeftLanding.current = true;
    recenterRef.current = true;
  }, [landing, recenterRef]);

  useFrame(() => {
    const controls = controlsRef.current;
    if (!controls) return;

    const target = targetRef?.current ?? null;
    const viewport = size.width <= MOBILE_MAX_WIDTH ? "mobile" : "desktop";

    const range = target
      ? (() => {
          const framing = FRAMING[target.framing][viewport];
          const near = target.radius * framing.min;
          const far = target.radius * framing.max;
          return {
            near,
            far,
            distance: lerp(near, far, 1 - DEFAULT_TARGET_ZOOM),
          };
        })()
      : null;

    if (recenterRef.current && target && range) {
      // Eased as an offset from the pivot, so a moving body does not leave the
      // glide trailing behind it.
      offset.copy(camera.position).sub(controls.target);
      desiredOffset.copy(DEFAULT_DIRECTION).multiplyScalar(range.distance);
      offset.lerp(desiredOffset, RECENTER_EASING);

      if (
        offset.distanceTo(desiredOffset) <
        range.distance * RECENTER_TOLERANCE
      ) {
        offset.copy(desiredOffset);
        recenterRef.current = false;
      }

      camera.position.copy(controls.target).add(offset);
    } else if (recenterRef.current) {
      camera.position.lerp(DEFAULT_CAMERA_POSITION, RECENTER_EASING);
      controls.target.lerp(HOME, RECENTER_EASING);

      if (
        camera.position.distanceTo(DEFAULT_CAMERA_POSITION) < RECENTER_THRESHOLD
      ) {
        camera.position.copy(DEFAULT_CAMERA_POSITION);
        controls.target.copy(HOME);
        recenterRef.current = false;
      }
    }

    if (zoomable && zoomRef.current !== 0) {
      recenterRef.current = false;

      offset.copy(camera.position).sub(controls.target);
      const distance = offset.length();
      const next = distance + zoomStep(distance) * zoomRef.current;

      camera.position
        .copy(controls.target)
        .addScaledVector(
          offset.normalize(),
          Math.min(Math.max(next, controls.minDistance), controls.maxDistance)
        );
    }

    if (target && range) {
      if (framedTarget.current !== target) {
        framedTarget.current = target;
        zoomFree.current = false;
        controls.maxDistance = Math.min(
          controls.maxDistance,
          camera.position.distanceTo(controls.target)
        );
      }

      // The lag here is the legacy's elastic tether, not a bug. Do not
      // cancel it -- see README, "The elastic tether is deliberate".
      pivotBefore.copy(controls.target);
      controls.target.lerp(target.position, FOLLOW_EASING);

      const arrived =
        controls.target.distanceTo(target.position) < ARRIVAL_THRESHOLD;

      // Only an orbit framing is ever zoomed, and only once the fly-to and any
      // recentre have settled -- see README, "Zoom".
      if (!zoomable || target.framing !== "orbit" || recenterRef.current) {
        zoomFree.current = false;
      } else if (arrived) {
        zoomFree.current = true;
      }

      if (zoomFree.current) {
        // Open limits no longer pull the camera along, so it moves with the
        // pivot itself.
        camera.position.add(pivotBefore.sub(controls.target).negate());
        controls.minDistance = range.near;
        controls.maxDistance = range.far;
      } else {
        controls.minDistance = lerp(
          controls.minDistance,
          range.distance,
          FOLLOW_EASING
        );
        controls.maxDistance = lerp(
          controls.maxDistance,
          range.distance,
          FOLLOW_EASING
        );
      }

      controls.enabled = enabled && arrived && !recenterRef.current;

      driveControls(controls);
    } else {
      framedTarget.current = null;
      zoomFree.current = false;

      // Deselecting returns the pivot to the Sun. Without it the camera keeps
      // orbiting wherever the last body was -- see README.
      controls.target.lerp(HOME, FOLLOW_EASING);
      controls.minDistance = lerp(
        controls.minDistance,
        CAMERA_LIMITS.min,
        FOLLOW_EASING
      );
      controls.maxDistance = lerp(
        controls.maxDistance,
        CAMERA_LIMITS.max,
        FOLLOW_EASING
      );
      controls.enabled = enabled;
      driveControls(controls);
    }

    // Eased as a share of the viewing distance, then scaled by it, so the
    // shift keeps its place on screen through a zoom and a fly-to -- see
    // README.
    if (target && range) {
      desiredShift
        .copy(FRAMING_OFFSET[target.framing][viewport])
        .multiplyScalar(target.radius / range.distance);
    } else {
      desiredShift.set(0, 0);
    }
    appliedShift.lerp(desiredShift, FOLLOW_EASING);
    scaledShift
      .copy(appliedShift)
      .multiplyScalar(camera.position.distanceTo(controls.target));
    applyShift(camera as PerspectiveCamera, controls.target, scaledShift, size);
  }, CAMERA_PRIORITY);

  return (
    <OrbitControls
      ref={controlsRef}
      enabled={enabled}
      makeDefault
      enableZoom={zoomable}
      enableDamping
      dampingFactor={0.06}
      // Panning away from the sun loses the frame of reference.
      enablePan={false}
      minDistance={CAMERA_LIMITS.min}
      maxDistance={CAMERA_LIMITS.max}
      zoomSpeed={0.8}
      rotateSpeed={0.5}
    />
  );
};

export default Camera;
