"use client";

import { useEffect, useState, type FunctionComponent } from "react";
import clsx from "clsx/lite";
import useClientTranslation from "@/lib/i18n/client";
import { useSceneControls, type ZoomDirection } from "@/contexts/SceneControls";
import Icon, { type IconName } from "@/components/atoms/Icon";
import styles from "./styles.module.css";

const ZoomButton: FunctionComponent<{
  icon: IconName;
  label: string;
  direction: Exclude<ZoomDirection, 0>;
  disabled: boolean;
}> = ({ icon, label, direction, disabled }) => {
  const { setZoom } = useSceneControls();

  useEffect(() => () => setZoom(0), [setZoom]);

  // A disabled button gets no release, so a press held across the switch
  // would leave the camera travelling.
  useEffect(() => {
    if (disabled) setZoom(0);
  }, [disabled, setZoom]);

  return (
    <button
      type="button"
      className={styles.button}
      aria-label={label}
      disabled={disabled}
      onPointerDown={(event) => {
        setZoom(direction);

        /* Capture so a pointer that slides off the button still reports its
           release here, rather than leaving the camera travelling. */
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerUp={() => setZoom(0)}
      onPointerCancel={() => setZoom(0)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") setZoom(direction);
      }}
      onKeyUp={() => setZoom(0)}
      onBlur={() => setZoom(0)}
    >
      <Icon name={icon} aria-hidden />
    </button>
  );
};

interface MapControlsProps {
  locale: string;
  /** The object detail is open, so on a phone the stack clears it. */
  shifted?: boolean;
  /** Hidden on a tour, disabled on a close-up -- see `zoomAllowed`. */
  zoom?: "enabled" | "disabled" | "hidden";
}

const MapControls: FunctionComponent<MapControlsProps> = ({
  locale,
  shifted = false,
  zoom = "enabled",
}) => {
  const { t } = useClientTranslation(locale);
  const { recenter } = useSceneControls();
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    sync();

    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => undefined);
  };

  return (
    <div
      className={clsx(styles.controls, shifted && styles.shifted)}
      role="group"
      aria-label={t("mapcontrols.aria")}
      data-wizard-step="mapcontrols"
    >
      <button
        type="button"
        className={styles.button}
        aria-label={t("mapcontrols.recenter")}
        onClick={recenter}
      >
        <Icon name="recenter" aria-hidden />
      </button>

      {zoom !== "hidden" && (
        <>
          <ZoomButton
            icon="zoomIn"
            label={t("mapcontrols.zoom_in")}
            direction={-1}
            disabled={zoom === "disabled"}
          />
          <ZoomButton
            icon="zoomOut"
            label={t("mapcontrols.zoom_out")}
            direction={1}
            disabled={zoom === "disabled"}
          />
        </>
      )}

      <button
        type="button"
        className={styles.button}
        aria-label={t("navigation.fullscreen")}
        aria-pressed={fullscreen}
        onClick={toggleFullscreen}
      >
        <Icon name={fullscreen ? "fullscreenOff" : "fullscreen"} aria-hidden />
      </button>
    </div>
  );
};

export default MapControls;
