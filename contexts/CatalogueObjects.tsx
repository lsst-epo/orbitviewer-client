"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type FunctionComponent,
  type PropsWithChildren,
} from "react";
import type { OrbitElements } from "@/lib/solar/types";
import { fromPlanetElements } from "@/lib/solar/elements";
import { isSunId, resolveObject } from "@/lib/explorer/resolveObject";
import { useExplorer } from "@/contexts/Explorer";
import { useSolarData } from "@/contexts/SolarData";

interface CatalogueObjectsValue {
  /** Objects from the cloud catalogue that the dataset does not carry. */
  objects: Array<OrbitElements>;
  /** The selected object is not local and its lookup has not settled. */
  pending: boolean;
  /** Keeps cloud search results, so opening one needs no second request. */
  remember: (objects: Array<OrbitElements>) => void;
}

const CatalogueObjectsContext = createContext<CatalogueObjectsValue | null>(
  null
);

/**
 * Holds cloud-only objects for the detail pane and the scene, and fetches the
 * selected one by designation when nothing local has it -- a reload or a
 * shared link. See lib/explorer README.
 */
const CatalogueObjectsProvider: FunctionComponent<PropsWithChildren> = ({
  children,
}) => {
  const { params, planets, dwarfPlanets } = useExplorer();
  const { elements, loading } = useSolarData();

  const [objects, setObjects] = useState<Array<OrbitElements>>([]);
  /** Lowercased ids whose lookup came back empty or failed. */
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set());

  const remember = useCallback((found: Array<OrbitElements>) => {
    if (found.length === 0) return;

    setObjects((current) => {
      const known = new Set(current.map(({ id }) => id));
      const added = found.filter(({ id }) => !known.has(id));
      return added.length ? [...current, ...added] : current;
    });
  }, []);

  const bodies = useMemo(
    () =>
      [...planets, ...dwarfPlanets].map((planet) => fromPlanetElements(planet)),
    [planets, dwarfPlanets]
  );

  const id = params.object;
  const resolved = useMemo(
    () => Boolean(resolveObject(id, [bodies, elements, objects])),
    [id, bodies, elements, objects]
  );

  const needed =
    Boolean(id) && !isSunId(id) && !resolved && !missing.has(id!.toLowerCase());

  // Waits for the dataset, which usually has the object, before asking.
  useEffect(() => {
    if (!needed || loading || !id) return;

    const controller = new AbortController();

    fetch(`/api/object/${encodeURIComponent(id)}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 404) return null;
        if (!response.ok)
          throw new Error(`Lookup responded ${response.status}`);
        return ((await response.json()) as { result: OrbitElements }).result;
      })
      .then((result) => {
        if (result) remember([result]);
        else setMissing((current) => new Set(current).add(id.toLowerCase()));
      })
      .catch((cause: Error) => {
        if (cause.name === "AbortError") return;
        console.error(cause);
        setMissing((current) => new Set(current).add(id.toLowerCase()));
      });

    return () => controller.abort();
  }, [needed, loading, id, remember]);

  const value = useMemo<CatalogueObjectsValue>(
    () => ({ objects, pending: needed, remember }),
    [objects, needed, remember]
  );

  return (
    <CatalogueObjectsContext.Provider value={value}>
      {children}
    </CatalogueObjectsContext.Provider>
  );
};

export const useCatalogueObjects = (): CatalogueObjectsValue => {
  const context = useContext(CatalogueObjectsContext);

  if (!context) {
    throw new Error(
      "useCatalogueObjects must be used within a CatalogueObjectsProvider"
    );
  }

  return context;
};

export default CatalogueObjectsProvider;
