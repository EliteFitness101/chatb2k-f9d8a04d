import { describe, expect, it } from "vitest";
import { isNoCappnAgencyAssetCleared } from "../src/lib/no-cappn-agency-rights.server";

describe("No Cappn agency asset rights gate", () => {
  it("allows only an explicitly approved, unblocked agency asset", () => {
    expect(isNoCappnAgencyAssetCleared({ rights_review_status: "approved", publishing_blocked: false })).toBe(true);
  });

  it("rejects pending per-asset evidence", () => {
    expect(isNoCappnAgencyAssetCleared({ rights_review_status: "pending_per_asset_evidence", publishing_blocked: true })).toBe(false);
  });

  it("rejects approved rows that remain publishing-blocked", () => {
    expect(isNoCappnAgencyAssetCleared({ rights_review_status: "approved", publishing_blocked: true })).toBe(false);
  });

  it("fails closed for missing or incomplete agency rights evidence", () => {
    expect(isNoCappnAgencyAssetCleared(null)).toBe(false);
    expect(isNoCappnAgencyAssetCleared(undefined)).toBe(false);
    expect(isNoCappnAgencyAssetCleared({ rights_review_status: "approved" })).toBe(false);
    expect(isNoCappnAgencyAssetCleared({ publishing_blocked: false })).toBe(false);
  });
});
