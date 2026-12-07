export type AttributionIdentity = {
  anonymous_id?: string | null;
  rsid?: string | null;
};

export function persistedAttributionIdentity(attribution: AttributionIdentity) {
  return {
    anonymous_id: attribution.anonymous_id || null,
    rsid: attribution.rsid || null,
  };
}
