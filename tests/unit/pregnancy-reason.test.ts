import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pregnancyReason } from "@/lib/practice";

describe("pregnancyReason (visitors from the free-pregnancy-test ad)", () => {
  it("uses the office's own wording when Pregnancy Test isn't on the lists", () => {
    const list = ["Gynecology Consultation", "Pregnancy, Missed Period or Possible Pregnancy"];
    assert.equal(pregnancyReason([list, list]), "Pregnancy, Missed Period or Possible Pregnancy");
  });
  it("prefers Pregnancy Test, and doesn't take an unrelated pregnancy reason", () => {
    assert.equal(pregnancyReason([["Confirmation of Pregnancy"], ["Pregnancy Test"]]), "Pregnancy Test");
    assert.equal(pregnancyReason([["Unwanted Pregnancy", "Pregnancy Follow Up"]]), "Pregnancy Test");
  });
});
