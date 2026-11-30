"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FunctionComponent,
  type TransitionEvent,
} from "react";
import clsx from "clsx/lite";
import useClientTranslation from "@/lib/i18n/client";
import Icon from "@/components/atoms/Icon";
import styles from "./styles.module.css";

const STORAGE_KEY = "wizardSkipped";

/** Padding around the spotlit element, in px. Ported from the legacy. */
const SPOTLIGHT_INSET = 6;

/**
 * Longest wait for a fade's `transitionend`. Well past the durations in the
 * stylesheet: the scene can delay a transition's start by several frames.
 */
const FADE_TIMEOUT_MS = 1000;

/** Where the card sits relative to the spotlight. Phones override this. */
type Placement = "beside" | "above" | "aboveEnd" | "belowEnd";

interface Step {
  /**
   * Matches `data-wizard-step` in the chrome. Several elements may share one
   * value; the spotlight covers them all.
   */
  target: string;
  copyKey: string;
  placement: Placement;
}

const STEPS: Array<Step> = [
  {
    target: "toolbar",
    copyKey: "wizard.content.toolbar",
    placement: "beside",
  },
  {
    target: "timemachine",
    copyKey: "wizard.content.time_controls",
    placement: "above",
  },
  {
    target: "mapcontrols",
    copyKey: "wizard.content.map_controls",
    placement: "aboveEnd",
  },
  {
    target: "navigation",
    copyKey: "wizard.content.share_menu",
    placement: "belowEnd",
  },
  {
    target: "tours",
    copyKey: "wizard.content.guides",
    placement: "beside",
  },
];

interface Spotlight {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface Layout {
  spotlight: Spotlight | null;
  cardHeight: number;
}

const targetsOf = (step: Step): Array<Element> =>
  Array.from(document.querySelectorAll(`[data-wizard-step="${step.target}"]`));

const spotlightOf = (step: Step): Spotlight | null => {
  const rects = targetsOf(step).map((element) =>
    element.getBoundingClientRect()
  );

  if (!rects.length) return null;

  return {
    top: Math.min(...rects.map(({ top }) => top)) - SPOTLIGHT_INSET,
    right: Math.max(...rects.map(({ right }) => right)) + SPOTLIGHT_INSET,
    bottom: Math.max(...rects.map(({ bottom }) => bottom)) + SPOTLIGHT_INSET,
    left: Math.min(...rects.map(({ left }) => left)) - SPOTLIGHT_INSET,
  };
};

const sameLayout = (a: Layout, b: Layout): boolean =>
  a.cardHeight === b.cardHeight &&
  a.spotlight?.top === b.spotlight?.top &&
  a.spotlight?.right === b.spotlight?.right &&
  a.spotlight?.bottom === b.spotlight?.bottom &&
  a.spotlight?.left === b.spotlight?.left;

const fadeTimeout = (): number =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
    ? 0
    : FADE_TIMEOUT_MS;

/** Whether the walkthrough has been dismissed before. */
export const wizardDismissed = (): boolean => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return true;
  }
};

const Wizard: FunctionComponent<{
  locale: string;
  onDismiss: () => void;
}> = ({ locale, onDismiss }) => {
  const { t } = useClientTranslation(locale);
  const titleId = useId();
  const bodyId = useId();

  const [index, setIndex] = useState(0);
  const [{ spotlight, cardHeight }, setLayout] = useState<Layout>({
    spotlight: null,
    cardHeight: 0,
  });
  const [changing, setChanging] = useState(false);
  const [closing, setClosing] = useState(false);

  const cardRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const faded = useRef<(() => void) | undefined>(undefined);

  const step = STEPS[index];
  const last = index === STEPS.length - 1;

  // Layout effect: the step's new copy and position must land in one paint.
  useLayoutEffect(() => {
    const measure = () => {
      const next: Layout = {
        spotlight: spotlightOf(step),
        cardHeight: cardRef.current?.offsetHeight ?? 0,
      };

      setLayout((current) => (sameLayout(current, next) ? current : next));
    };

    measure();

    const observer = new ResizeObserver(measure);
    targetsOf(step).forEach((element) => observer.observe(element));
    if (cardRef.current) observer.observe(cardRef.current);

    // A ResizeObserver misses a target that moves without changing size.
    window.addEventListener("resize", measure);
    document.addEventListener("transitionend", measure);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      document.removeEventListener("transitionend", measure);
    };
  }, [step]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const finishFade = useCallback(() => {
    clearTimeout(timer.current);

    const action = faded.current;
    faded.current = undefined;
    action?.();
  }, []);

  const afterFade = useCallback(
    (action: () => void) => {
      clearTimeout(timer.current);
      faded.current = action;
      timer.current = setTimeout(finishFade, fadeTimeout());
    },
    [finishFade]
  );

  const goTo = (next: number) => {
    if (changing || closing) return;

    setChanging(true);
    afterFade(() => {
      setIndex(next);
      setChanging(false);
    });
  };

  const onFaded = (event: TransitionEvent<HTMLDivElement>) => {
    const fading = closing ? event.currentTarget : cardRef.current;

    if (event.target === fading && event.propertyName === "opacity") {
      finishFade();
    }
  };

  const dismiss = useCallback(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, "true");
    } catch {
      // Non-fatal; it will just be offered again next time.
    }

    setClosing(true);
    afterFade(onDismiss);
  }, [afterFade, onDismiss]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !closing) dismiss();
    };

    document.addEventListener("keydown", onKeyDown);

    return () => document.removeEventListener("keydown", onKeyDown);
  }, [dismiss, closing]);

  return (
    <div
      className={clsx(
        styles.wizard,
        changing && styles.changing,
        closing && styles.closing
      )}
      style={
        spotlight
          ? ({
              "--spot-top": `${spotlight.top}px`,
              "--spot-right": `${spotlight.right}px`,
              "--spot-bottom": `${spotlight.bottom}px`,
              "--spot-left": `${spotlight.left}px`,
              "--card-height": `${cardHeight}px`,
            } as CSSProperties)
          : undefined
      }
      onTransitionEnd={onFaded}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
    >
      {spotlight && (
        <>
          {/* Four panels around the cut-out rather than the legacy's single
              masked overlay: a mask still swallows pointer events over the
              element it is meant to be revealing. */}
          <div className={clsx(styles.shade, styles.shadeTop)} />
          <div className={clsx(styles.shade, styles.shadeBottom)} />
          <div className={clsx(styles.shade, styles.shadeLeft)} />
          <div className={clsx(styles.shade, styles.shadeRight)} />

          <div className={styles.cover} aria-hidden />
          <div className={styles.ring} aria-hidden />
        </>
      )}

      <div
        ref={cardRef}
        className={clsx(
          styles.tooltip,
          spotlight && styles.anchored,
          spotlight && styles[step.placement]
        )}
      >
        <div className={styles.head}>
          <h2 className={styles.title} id={titleId}>
            {t("wizard.title")}
          </h2>
          <p className={styles.steps} role="status">
            {index + 1}/{STEPS.length}
          </p>
        </div>

        <p className={styles.body} id={bodyId}>
          {t(step.copyKey)}
        </p>

        <div className={styles.foot}>
          <button type="button" className={styles.skip} onClick={dismiss}>
            {t("wizard.button_group.skip")}
          </button>

          <div
            className={styles.group}
            role="group"
            aria-label={t("wizard.button_group.aria")}
          >
            <button
              type="button"
              className={styles.ghost}
              onClick={() => goTo(index - 1)}
              disabled={index === 0}
            >
              <Icon name="chevronLeft" aria-hidden />
              <span>{t("wizard.button_group.previous")}</span>
            </button>

            <button
              type="button"
              className={styles.primary}
              onClick={() => (last ? dismiss() : goTo(index + 1))}
            >
              <span>
                {last
                  ? t("wizard.button_group.finish")
                  : t("wizard.button_group.next")}
              </span>
              {!last && <Icon name="chevronRight" aria-hidden />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Wizard;
