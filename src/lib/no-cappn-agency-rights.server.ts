export type NoCappnAgencyAssetClearance = {
  rights_review_status?: string | null;
  publishing_blocked?: boolean | null;
};

export function isNoCappnAgencyAssetCleared(row: NoCappnAgencyAssetClearance | null | undefined): boolean {
  return row?.rights_review_status === "approved" && row.publishing_blocked === false;
}

/** Fail closed: archive presence alone is not rights approval. The exact agency, host mapping,
 * source and asset must have an explicit No Cappn per-asset clearance. */
export async function hasNoCappnAgencyAssetClearance(
  admin: any,
  input: { agencyId: string; hostMappingId: string; sourceId: string; assetId: string },
): Promise<boolean> {
  const { data, error } = await admin.from("no_cappn_agency_asset_archive_links")
    .select("rights_review_status,publishing_blocked")
    .eq("agency_id", input.agencyId)
    .eq("host_mapping_id", input.hostMappingId)
    .eq("source_id", input.sourceId)
    .eq("content_asset_id", input.assetId)
    .maybeSingle();
  return !error && isNoCappnAgencyAssetCleared(data);
}
