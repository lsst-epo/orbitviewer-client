"use client";

import {
  useEffect,
  useRef,
  type CSSProperties,
  type FunctionComponent,
  type RefObject,
} from "react";
import clsx from "clsx/lite";
import { useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { Group, MathUtils, PerspectiveCamera, Vector3 } from "three";
import Icon, { type IconName } from "@/components/atoms/Icon";
import type { SolarCategory } from "@/lib/solar/types";
import { occluders } from "./occluders";
import styles from "./styles.module.css";

export interface BodyLabelProps {
  id: string;
  name: string;
  category?: SolarCategory;
  /** Colour from Craft's objectTypes group. */
  color?: string | null;
  /** Scene radius, so the label clears the body's disc. */
  radius: number;
  /** Absent, the label only names the body and takes no input. */
  onSelect?: (id: string) => void;
}

/** Extra clearance above the body, as a multiple of its radius. */
const OFFSET = 1.6;

/** Camera distance over which the name fades out, in scene units: the legacy's. */
const FADE = { start: 5_000, end: 100_000 };

/** 1 up close, 0 past the fade, rounded so small camera moves write nothing. */
const nameOpacity = (distance: number): number => {
  const faded = MathUtils.clamp(
    (distance - FADE.start) / (FADE.end - FADE.start),
    0,
    1
  );
  return Math.round((1 - faded) * 100) / 100;
};

/** A body smaller than this on screen, in px, never covers a label: the legacy's. */
const MIN_OCCLUDER_DIAMETER = 20;

const scratch = new Vector3();

/** On-screen position in CSS px, written to `target`. */
const toScreen = (
  world: Vector3,
  camera: PerspectiveCamera,
  size: { width: number; height: number },
  target: Vector3
) => {
  target.copy(world).project(camera);
  target.set(
    ((target.x + 1) / 2) * size.width,
    ((1 - target.y) / 2) * size.height,
    0
  );
  return target;
};

/**
 * Whether a body nearer the camera than the label covers any of it on screen.
 * Bodies are treated as their screen-space disc.
 */
function isCovered(
  id: string,
  distance: number,
  rect: { left: number; top: number; right: number; bottom: number },
  camera: PerspectiveCamera,
  size: { width: number; height: number }
): boolean {
  const pxPerUnitAtOne =
    size.height / 2 / Math.tan(MathUtils.degToRad(camera.fov / 2));

  for (const occluder of occluders) {
    const object = occluder.object.current;
    if (!object || occluder.id === id) continue;

    object.getWorldPosition(scratch);
    const occluderDistance = scratch.distanceTo(camera.position);
    if (occluderDistance >= distance) continue;

    const radius = (occluder.radius / occluderDistance) * pxPerUnitAtOne;
    if (radius * 2 < MIN_OCCLUDER_DIAMETER) continue;

    toScreen(scratch, camera, size, scratch);
    const dx = scratch.x - MathUtils.clamp(scratch.x, rect.left, rect.right);
    const dy = scratch.y - MathUtils.clamp(scratch.y, rect.top, rect.bottom);
    if (dx * dx + dy * dy <= radius * radius) return true;
  }

  return false;
}

const BodyLabel: FunctionComponent<BodyLabelProps> = ({
  id,
  name,
  category,
  color,
  radius,
  onSelect,
}) => {
  const groupRef = useRef<Group>(null);
  const pointerRef = useRef<HTMLElement>(null);
  const opacity = useRef<number | null>(null);
  const covered = useRef(false);
  // Tracked in script, as the legacy did, rather than with CSS `:hover`, which
  // the browser does not re-evaluate while a label moves under a still pointer.
  const hovered = useRef(false);
  const labelSize = useRef({ width: 0, height: 0, offset: 0 });
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const size = useThree((state) => state.size);
  const world = useRef(new Vector3());
  const screen = useRef(new Vector3());
  const forward = useRef(new Vector3());

  // Measured once and on resize, so the per-frame check never forces layout.
  useEffect(() => {
    const pointer = pointerRef.current;
    if (!pointer) return;

    const measure = () => {
      const chip = pointer.firstElementChild as HTMLElement | null;
      labelSize.current = {
        width: pointer.offsetWidth,
        height: pointer.offsetHeight,
        offset: chip ? chip.offsetWidth / 2 : 0,
      };
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(pointer);

    return () => observer.disconnect();
  }, []);

  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;

    group.getWorldPosition(world.current);
    camera.getWorldDirection(forward.current);

    const distance = world.current.distanceTo(camera.position);
    toScreen(world.current, camera, size, screen.current);
    group.visible = world.current.sub(camera.position).dot(forward.current) > 0;

    const pointer = pointerRef.current;
    if (!pointer || !group.visible) return;

    // Both written to the DOM only on change, since this runs every frame.
    const next = hovered.current ? 1 : nameOpacity(distance);
    if (next !== opacity.current) {
      opacity.current = next;
      pointer.style.setProperty("--label-opacity", String(next));
    }

    const { width, height, offset } = labelSize.current;
    const left = screen.current.x - offset;
    const top = screen.current.y - height / 2;
    const behind =
      !hovered.current &&
      isCovered(
        id,
        distance,
        { left, top, right: left + width, bottom: top + height },
        camera,
        size
      );
    if (behind !== covered.current) {
      covered.current = behind;
      pointer.toggleAttribute("data-covered", behind);
    }
  });

  const style = color
    ? ({ "--pointer-color": color } as CSSProperties)
    : undefined;

  const content = (
    <>
      {category && (
        <span className={styles.chip} aria-hidden>
          <Icon name={category as IconName} className={styles.icon} />
        </span>
      )}
      <span className={styles.text}>{name}</span>
    </>
  );

  return (
    <group ref={groupRef} position={[0, radius * OFFSET, 0]}>
      <Html
        // Not drei's `center`: the disc is what sits on the object, and the
        // label offsets itself in CSS -- see README.
        // Over the scene but under the interface panels; drei's default of 16
        // put them over the splash scrim and the panels.
        zIndexRange={[2, 0]}
        wrapperClass={styles.wrapper}
        // drei's `pointerEvents` prop only applies in `transform` mode, so the
        // content box is made transparent to the pointer here. Without it,
        // each label's box covers its neighbours and swallows orbit drags.
        className={styles.content}
      >
        {onSelect ? (
          <button
            ref={pointerRef as RefObject<HTMLButtonElement>}
            type="button"
            className={clsx(styles.pointer, styles.selectable)}
            style={style}
            onClick={() => onSelect(id)}
            onPointerEnter={(event) => {
              hovered.current = true;
              event.currentTarget.toggleAttribute("data-hovered", true);
            }}
            onPointerLeave={(event) => {
              hovered.current = false;
              event.currentTarget.toggleAttribute("data-hovered", false);
            }}
          >
            {content}
          </button>
        ) : (
          <span ref={pointerRef} className={styles.pointer} style={style}>
            {content}
          </span>
        )}
      </Html>
    </group>
  );
};

export default BodyLabel;
