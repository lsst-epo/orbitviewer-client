"use client";

import { useId, type FunctionComponent } from "react";
import clsx from "clsx/lite";
import useClientTranslation from "@/lib/i18n/client";
import Icon, { type IconName } from "@/components/atoms/Icon";
import type { Range } from "@/lib/solar/categories";
import styles from "./styles.module.css";

/** How close to an end the thumb may sit before its bubble is re-aligned. */
const EDGE_MARGIN = 0.15;

export interface GraphProps {
  locale: string;
  label: string;
  /** Shown next to the label -- the legacy put the property name here. */
  detail?: string;
  value: number;
  range: Range;
  format: (value: number) => string;
  icons?: [IconName?, IconName?];
  /** Captions the scale's ends as the closest and farthest points. */
  showGraphScaleLabels?: boolean;
}

const Graph: FunctionComponent<GraphProps> = ({
  locale,
  label,
  detail,
  value,
  range,
  format,
  icons = [],
  showGraphScaleLabels = false,
}) => {
  const { t } = useClientTranslation(locale);
  const labelId = useId();
  const [startIcon, endIcon] = icons;

  const span = range.max - range.min;
  const fraction =
    span > 0 ? Math.min(Math.max((value - range.min) / span, 0), 1) : 0;

  return (
    <div className={styles.graph}>
      <div className={styles.graphHead}>
        <h4 className={styles.graphLabel} id={labelId}>
          {label}
        </h4>
        {detail && <p className={styles.graphDetail}>{detail}</p>}
      </div>

      <div className={styles.graphBody}>
        {startIcon && (
          <Icon name={startIcon} className={styles.graphIcon} aria-hidden />
        )}

        <div
          className={styles.progress}
          role="meter"
          aria-labelledby={labelId}
          aria-valuenow={value}
          aria-valuemin={range.min}
          aria-valuemax={range.max}
          aria-valuetext={format(value)}
        >
          <div
            className={styles.progressFill}
            style={{ width: `${fraction * 100}%` }}
          >
            <span className={styles.thumb} aria-hidden>
              <span
                className={clsx(
                  styles.tooltip,
                  fraction > 1 - EDGE_MARGIN && styles.tooltipEnd,
                  fraction < EDGE_MARGIN && styles.tooltipStart
                )}
              >
                {format(value)}
              </span>
            </span>
          </div>
        </div>

        {endIcon && (
          <Icon name={endIcon} className={styles.graphIcon} aria-hidden />
        )}
      </div>

      <div
        className={clsx(
          styles.graphScale,
          showGraphScaleLabels && styles.graphScaleCaptioned
        )}
        aria-hidden
      >
        <div className={styles.graphScaleEnd}>
          <span>{format(range.min)}</span>
          {showGraphScaleLabels && (
            <span className={styles.graphScaleLabel}>
              {t("object.how_far.closest")}
            </span>
          )}
        </div>
        <div className={styles.graphScaleEnd}>
          <span>{format(range.max)}</span>
          {showGraphScaleLabels && (
            <span className={styles.graphScaleLabel}>
              {t("object.how_far.farthest")}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export default Graph;
