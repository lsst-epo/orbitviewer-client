"server-only";

import { env } from "@/env";

/** Object type codes as stored in Craft's objectTypes category group. */
export type ObjectTypeCode = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface OrbitElements {
  a: number;
  mean_anomaly: number;
  mean_motion: number;
  node: number;
  i: number;
  e: number;
  q: number;
  rubin_discovery: boolean;
  object_type: Array<number>;
  epoch_mjd: number;
  peri_time: number;
  argperi: number;
  mpcdesignation: string;
  fulldesignation: string;
}

/**
 * Server-side fetch sends no Origin of its own, and the Hasura proxy checks it
 * against an allow-list, so present the site's public origin.
 */
const siteOrigin = new URL(env.ROOT_DOMAIN).origin;

interface HasuraResponse<T> {
  data?: T;
  errors?: Array<{ message: string }>;
}

async function hasuraQuery<T>(
  query: string,
  variables: Record<string, unknown> = {},
  fetchOptions: RequestInit = {}
): Promise<T | undefined> {
  const response = await fetch(env.HASURA_GRAPHQL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Origin: siteOrigin,
    },
    body: JSON.stringify({ query, variables }),
    ...fetchOptions,
  });

  if (!response.ok) {
    console.error(`Hasura query failed: ${response.status}`);
    return undefined;
  }

  const result = (await response.json()) as HasuraResponse<T>;

  if (result.errors?.length) {
    result.errors.forEach(({ message }) => console.error(message));
    return undefined;
  }

  return result.data;
}

/**
 * The `mpc_orbits` selection behind `OrbitElements`. The plain `a`, mean
 * anomaly and mean motion columns are empty; the `_rubin` ones match the
 * dataset files.
 */
const ORBIT_FIELDS = `
  a: a_rubin
  mean_anomaly: mean_anomaly_rubin
  mean_motion: mean_motion_rubin
  node
  i
  e
  q
  rubin_discovery
  object_type
  epoch_mjd
  peri_time
  argperi
  mpcdesignation: packed_primary_provisional_designation
  fulldesignation: unpacked_primary_provisional_designation
`;

export interface SearchFilters {
  /** Object type codes to include. 0 is always included (unclassified). */
  types?: Array<ObjectTypeCode>;
  /** undefined = no filter, true = Rubin discoveries only, false = exclude. */
  rubinDiscovery?: boolean;
  limit?: number;
}

/**
 * Free-text search across packed and unpacked MPC designations.
 * Replaces the legacy async web worker in `src/assets/js/search.js`.
 */
export async function searchSolarElements(
  q: string,
  { types = [], rubinDiscovery, limit = 100 }: SearchFilters = {}
): Promise<Array<OrbitElements>> {
  /**
   * Clauses are assembled rather than always present. Hasura reads
   * `_in: []` as "match none", so a types clause with an empty list returned
   * zero results for every unfiltered search -- which is the panel's default
   * state, so the whole cloud search came back empty unless a category
   * filter happened to be on.
   *
   * The variable declaration goes with the clause: a declared-but-unused
   * variable makes the whole document invalid.
   */
  const filtered = types.length > 0;

  const query = `
    query SearchOrbits(
      $q: String!
      ${filtered ? "$types: [Int!]" : ""}
      ${rubinDiscovery === undefined ? "" : "$rubinDiscovery: Boolean"}
      $limit: Int!
    ) {
      mpc_orbits(
        where: {
          _or: [
            { packed_primary_provisional_designation: { _ilike: $q } }
            { unpacked_primary_provisional_designation: { _ilike: $q } }
          ]
          ${filtered ? "object_type_int: { _in: $types }" : ""}
          ${rubinDiscovery === undefined ? "" : "rubin_discovery: { _eq: $rubinDiscovery }"}
        }
        limit: $limit
      ) {
        ${ORBIT_FIELDS}
      }
    }
  `;

  const data = await hasuraQuery<{ mpc_orbits: Array<OrbitElements> }>(
    query,
    {
      q: `%${q}%`,
      ...(filtered ? { types: [0, ...types] } : {}),
      ...(rubinDiscovery === undefined ? {} : { rubinDiscovery }),
      limit,
    },
    { cache: "no-store" }
  );

  return data?.mpc_orbits ?? [];
}

export interface ClassificationRange {
  cr_id: number;
  object_type: Array<number>;
  observed_object_type: string;
  observed_property: string;
  observed_range_type: string;
  observed_value: number;
  provid: string;
  mpc_orbits_id: number;
  date_last_updated: string;
}

/**
 * Per-category min/max bounds used to seed the filter sliders.
 * This is the one legacy REST endpoint still live on the proxy.
 */
export async function getClassificationRanges(): Promise<
  Array<ClassificationRange>
> {
  const response = await fetch(`${env.HASURA_URL}/classification_ranges`, {
    headers: { Origin: siteOrigin },
    next: { revalidate: 3600 },
  });

  if (!response.ok) {
    console.error(`Classification ranges failed: ${response.status}`);
    return [];
  }

  const json = (await response.json()) as {
    classification_ranges?: Array<ClassificationRange>;
  };

  return json.classification_ranges ?? [];
}

/**
 * One object by its packed or unpacked designation. Exact case wins, since
 * packed designations are base 62 (`A` and `a` differ); the case-insensitive
 * fallback mirrors `resolveObject`. The caller must reject `%` and `_`, which
 * `_ilike` reads as wildcards.
 */
export async function getSolarElement(
  designation: string
): Promise<OrbitElements | undefined> {
  const query = `
    query GetOrbit($designation: String!) {
      exact: mpc_orbits(
        where: {
          _or: [
            { packed_primary_provisional_designation: { _eq: $designation } }
            { unpacked_primary_provisional_designation: { _eq: $designation } }
          ]
        }
        limit: 1
      ) {
        ${ORBIT_FIELDS}
      }
      loose: mpc_orbits(
        where: {
          _or: [
            { packed_primary_provisional_designation: { _ilike: $designation } }
            { unpacked_primary_provisional_designation: { _ilike: $designation } }
          ]
        }
        limit: 1
      ) {
        ${ORBIT_FIELDS}
      }
    }
  `;

  const data = await hasuraQuery<{
    exact: Array<OrbitElements>;
    loose: Array<OrbitElements>;
  }>(query, { designation }, { next: { revalidate: 3600 } });

  if (!data) throw new Error("Object lookup failed");

  return data.exact[0] ?? data.loose[0];
}
