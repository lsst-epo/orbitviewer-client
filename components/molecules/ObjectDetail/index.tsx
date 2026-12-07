"use client";

import { useMemo, type CSSProperties, type FunctionComponent } from "react";
import Image from "next/image";
import useClientTranslation from "@/lib/i18n/client";
import useMounted from "@/lib/hooks/useMounted";
import {
  useExplorer,
  solarElementEntries,
  type SolarElementEntry,
} from "@/contexts/Explorer";
import { useSolarData } from "@/contexts/SolarData";
import { useSolarClock } from "@/contexts/SolarClock";
import { useCatalogueObjects } from "@/contexts/CatalogueObjects";
import { resolveObject, resolveCraftFor } from "@/lib/explorer/resolveObject";
import { supportsViewToggle, viewFor } from "@/lib/explorer/searchParams";
import { fromPlanetElements } from "@/lib/solar/elements";
import { calculateRanges, type Range } from "@/lib/solar/categories";
import { CATEGORY_LABELS } from "@/lib/solar/categoryLabels";
import { categoryColorMap } from "@/lib/solar/categoryColors";
import { craftCategory } from "@/lib/solar/solarItems";
import {
  distanceFromEarth,
  distanceFromSun,
  kmToMiles,
  meanAnomalyAt,
  nextPerihelion,
} from "@/lib/solar/stats";
import type { OrbitElements } from "@/lib/solar/types";
import Icon from "@/components/atoms/Icon";
import ToggleGroup from "@/components/atoms/ToggleGroup";
import Graph from "./Graph";
import OrbitalElement from "./OrbitalElement";
import styles from "./styles.module.css";

const AU = (value: number) => `${value.toFixed(2)}au`;

/** Craft returns `elementDiameter` as an untyped scalar. */
const diameterOf = (element: SolarElementEntry | undefined): number | null => {
  const raw = element?.elementDiameter;
  const value = typeof raw === "string" ? Number(raw) : raw;
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : null;
};

/** The object's own perihelion-to-aphelion span; `null` if unbound. */
const orbitRange = (object: OrbitElements): Range | null => {
  if (object.e >= 1 || !Number.isFinite(object.a)) return null;

  const aphelion = object.a * (1 + object.e);
  if (!(aphelion > object.q)) return null;

  return { min: object.q, max: aphelion };
};

/**
 * The nearest and farthest the object can be from Earth, given both orbits.
 * `null` if unbound, or for Earth itself.
 */
const earthDistanceRange = (
  object: OrbitElements,
  earth: OrbitElements | undefined
): Range | null => {
  const own = orbitRange(object);
  const other = earth ? orbitRange(earth) : null;
  if (!own || !other || object.id === earth?.id) return null;

  return {
    min: Math.max(own.min - other.max, other.min - own.max, 0),
    max: own.max + other.max,
  };
};

/** A distance on its bar, or the bare figure where there is no range. */
const DistanceToday: FunctionComponent<{
  label: string;
  value: number;
  range: Range | null;
  locale: string;
}> = ({ label, value, range, locale }) =>
  range ? (
    <Graph
      locale={locale}
      label={label}
      value={value}
      range={range}
      format={AU}
      showGraphScaleLabels
    />
  ) : (
    <p className={styles.value}>
      <span className={styles.primary}>{label}</span>
      <span className={styles.secondary}>{AU(value)}</span>
    </p>
  );

const BackButton: FunctionComponent<{
  label: string;
  onClick: () => void;
}> = ({ label, onClick }) => (
  <button type="button" className={styles.back} onClick={onClick}>
    <Icon name="chevronLeft" aria-hidden />
    <span>{label}</span>
  </button>
);

const ObjectDetail: FunctionComponent<{ locale: string }> = ({ locale }) => {
  const { t } = useClientTranslation(locale);
  const {
    params,
    setParams,
    closeObject,
    planets,
    dwarfPlanets,
    elements: craftElements,
    categories,
    classificationRanges,
  } = useExplorer();
  const { elements: mpcElements } = useSolarData();
  const { objects: catalogueObjects, pending } = useCatalogueObjects();
  const { displayDate } = useSolarClock();

  const mounted = useMounted();

  const bodies = useMemo<Array<OrbitElements>>(
    () =>
      [...planets, ...dwarfPlanets].map((planet) => fromPlanetElements(planet)),
    [planets, dwarfPlanets]
  );

  const object = useMemo(
    () => resolveObject(params.object, [bodies, mpcElements, catalogueObjects]),
    [params.object, bodies, mpcElements, catalogueObjects]
  );

  const craft = useMemo(
    () =>
      resolveCraftFor(
        solarElementEntries(craftElements),
        object,
        params.object
      ),
    [craftElements, object, params.object]
  );

  const earth = useMemo(
    () => bodies.find((body) => body.id === "earth"),
    [bodies]
  );

  const categoryColors = useMemo(
    () => categoryColorMap(categories),
    [categories]
  );

  // Craft's category wins, as it does for the scene's named objects: the
  // dataset leaves some curated objects unclassified, and those resolve to
  // "asteroids" -- see lib/solar README.
  const category = (craft && craftCategory(craft)) || object?.category;

  const ranges = useMemo(() => {
    if (!category) return null;

    const forProperty = (property: string) =>
      calculateRanges(property, classificationRanges, bodies)[category];

    return { a: forProperty("a"), e: forProperty("e"), i: forProperty("i") };
  }, [category, classificationRanges, bodies]);

  if (!params.object) return null;

  if (!object && !craft) {
    return (
      <div className={styles.detail}>
        <BackButton label={t("core.back")} onClick={closeObject} />
        <p className={styles.empty}>
          {pending
            ? t("core.loading")
            : t("search.not_found", { query: params.object })}
        </p>
      </div>
    );
  }

  const label = category ? CATEGORY_LABELS[category] : null;
  const diameter = diameterOf(craft);
  const description = craft?.textBody?.html;
  const hero = craft?.elementPreview?.[0]?.url;

  const live = mounted && object ? object : null;
  const sunDistance = live ? distanceFromSun(live, displayDate) : null;
  const earthDistance = live
    ? distanceFromEarth(live, earth, displayDate)
    : null;
  const perihelion = live ? nextPerihelion(live, displayDate) : null;

  const daysToPerihelion = perihelion
    ? Math.floor(
        (perihelion.getTime() - displayDate.getTime()) / (1000 * 60 * 60 * 24)
      )
    : null;

  return (
    <article className={styles.detail}>
      <BackButton label={t("core.back")} onClick={closeObject} />

      <header className={styles.heading}>
        <h2 className={styles.title}>
          {craft?.title ?? object?.fulldesignation ?? params.object}
        </h2>

        {craft && object?.fulldesignation && (
          <dl className={styles.designation}>
            <dt className={styles.designationLabel}>
              {t("object.designation")}
            </dt>
            <dd className={styles.designationValue}>
              {object.fulldesignation}
            </dd>
          </dl>
        )}

        {hero && (
          <div className={styles.hero}>
            <Image
              src={hero}
              alt={`${t("object.hero.alt")} ${craft?.title ?? ""}`.trim()}
              width={800}
              height={800}
              sizes="(max-width: 48rem) 100vw, 24rem"
            />
          </div>
        )}

        {label && (
          <p className={styles.category}>
            <span
              className={styles.chip}
              style={
                {
                  "--chip-color":
                    categoryColors.get(label.icon) ??
                    `var(--color-${label.icon})`,
                } as CSSProperties
              }
            >
              <Icon name={label.icon} className={styles.chipIcon} aria-hidden />
              <span>{t(label.nameKey)}</span>
            </span>
          </p>
        )}

        {description && (
          <div
            className={styles.description}
            dangerouslySetInnerHTML={{ __html: description }}
          />
        )}
      </header>

      {object && supportsViewToggle(object.id) && (
        <ToggleGroup<"object" | "orbit">
          label={t("object.view.label")}
          options={[
            { value: "object", label: t("object.view.object") },
            { value: "orbit", label: t("object.view.orbit") },
          ]}
          value={viewFor(params.view, object.id)}
          onChange={(view) => setParams({ view })}
        />
      )}

      {diameter !== null && (
        <section className={styles.unit}>
          <h3 className={styles.unitTitle}>{t("object.diameter")}</h3>
          <p className={styles.value}>
            <span className={styles.primary}>{diameter.toFixed(2)}km</span>
            <span className={styles.secondary}>
              {kmToMiles(diameter).toFixed(2)}mi
            </span>
          </p>
        </section>
      )}

      {object && ranges && label && (
        <section className={styles.unit}>
          <h3 className={styles.unitTitle}>
            {t("object.comparison").replace("%category%", t(label.nameKey))}
          </h3>
          {/* Semi-major axis is negative for an unbound orbit, so it is not
              a distance and cannot be compared against one. */}
          {object.e < 1 ? (
            <Graph
              locale={locale}
              label={t("object.sun_graph.title")}
              detail={t("object.sun_graph.detail")}
              value={object.a}
              range={ranges.a}
              format={AU}
            />
          ) : (
            <p className={styles.value}>
              <span className={styles.primary}>
                {t("object.perihelion_distance")}
              </span>
              <span className={styles.secondary}>{AU(object.q)}</span>
            </p>
          )}
          <Graph
            locale={locale}
            label={t("object.deviation_graph.title")}
            detail={t("object.deviation_graph.detail")}
            value={object.e}
            range={ranges.e}
            format={(value) => value.toFixed(3)}
          />
          <Graph
            locale={locale}
            label={t("object.angle_graph.title")}
            detail={t("object.angle_graph.detail")}
            value={object.i}
            range={ranges.i}
            format={(value) => `${value.toFixed(1)}°`}
          />
        </section>
      )}

      {object && (
        <section className={styles.unit}>
          <h3 className={styles.unitTitle}>
            {t("object.orbital_elements.title")}
          </h3>
          <ul
            className={styles.elements}
            aria-label={t("object.orbital_elements.aria")}
          >
            <OrbitalElement
              symbol="ω"
              label={t("object.orbital_elements.periapsis.aria")}
              value={object.w.toFixed(2)}
              description={t("object.orbital_elements.periapsis.tooltip")}
              infoLabel={t("object.orbital_elements.info")}
            />
            <OrbitalElement
              symbol="Ω"
              label={t("object.orbital_elements.longitude.aria")}
              value={object.N.toFixed(2)}
              description={t("object.orbital_elements.longitude.tooltip")}
              infoLabel={t("object.orbital_elements.info")}
            />
            <OrbitalElement
              symbol="v"
              label={t("object.orbital_elements.anomaly.aria")}
              value={live ? meanAnomalyAt(live, displayDate).toFixed(2) : ""}
              description={t("object.orbital_elements.anomaly.tooltip")}
              infoLabel={t("object.orbital_elements.info")}
            />
          </ul>
        </section>
      )}

      {perihelion && (
        <section className={styles.unit}>
          <h3 className={styles.unitTitle}>{t("object.closest_sun.title")}</h3>
          <p className={styles.value}>
            <time
              className={styles.primary}
              dateTime={perihelion.toISOString().slice(0, 10)}
            >
              {perihelion.toLocaleDateString(locale, {
                year: "numeric",
                month: "long",
                day: "2-digit",
              })}
            </time>
            {daysToPerihelion !== null && (
              <span className={styles.secondary}>
                {daysToPerihelion} {t("object.closest_sun.days_left")}
              </span>
            )}
          </p>
        </section>
      )}

      {live && sunDistance !== null && (
        <section className={styles.unit}>
          <h3 className={styles.unitTitle}>{t("object.how_far.title")}</h3>
          <DistanceToday
            label={t("object.how_far.from_sun")}
            value={sunDistance}
            range={orbitRange(live)}
            locale={locale}
          />

          {earthDistance !== null && (
            <DistanceToday
              label={t("object.how_far.from_earth")}
              value={earthDistance}
              range={earthDistanceRange(live, earth)}
              locale={locale}
            />
          )}
        </section>
      )}
    </article>
  );
};

export default ObjectDetail;
