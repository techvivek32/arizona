/**
 * The booking form kept on the patient's device (src/lib/booking-draft.ts):
 * saved and merged, put back, expired after two hours, wiped on request, and
 * the emailed code only reopened while it is still good.  npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clearDraft,
  codeStillGood,
  DRAFT_MINUTES,
  loadDraft,
  loadDraftPhoto,
  saveDraft,
} from "@/lib/booking-draft";

function memoryStore() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

const picked = { iso: "2026-12-28", slotId: "s1", time: "10:00 am", providerId: "shah", officeId: "maryvale" };
const form = {
  email: "pat@example.com",
  firstName: "Pat",
  lastName: "Doe",
  dob: "01-02-1995",
  phone: "6025550100",
  phoneCountry: "US",
  street: "1 Main St",
  unit: "",
  city: "Phoenix",
  state: "AZ",
  zip: "85031",
  sex: "Female",
  genderIdentity: "",
  pronouns: "",
};

describe("booking draft", () => {
  it("keeps what was typed and merges later steps into it", () => {
    const store = memoryStore();
    const t0 = 1_800_000_000_000;
    saveDraft({ picked, step: "visit", reason: "Pregnancy Test" }, t0, store);
    saveDraft({ form, step: "about" }, t0 + 1000, store);
    const draft = loadDraft(t0 + 2000, store);
    assert.deepEqual(draft?.picked, picked);
    assert.equal(draft?.reason, "Pregnancy Test");
    assert.equal(draft?.step, "about");
    assert.equal(draft?.form?.zip, "85031");
  });

  it("drops a field set to undefined (closing the form forgets the time, keeps the details)", () => {
    const store = memoryStore();
    const t0 = 1_800_000_000_000;
    saveDraft({ picked, step: "about", form }, t0, store);
    saveDraft({ picked: undefined, step: undefined }, t0 + 1000, store);
    const draft = loadDraft(t0 + 2000, store);
    assert.equal(draft?.picked, undefined);
    assert.equal(draft?.step, undefined);
    assert.equal(draft?.form?.firstName, "Pat");
  });

  it("expires after two hours and then forgets it", () => {
    const store = memoryStore();
    const t0 = 1_800_000_000_000;
    saveDraft({ form }, t0, store);
    assert.ok(loadDraft(t0 + (DRAFT_MINUTES - 1) * 60_000, store));
    assert.equal(loadDraft(t0 + (DRAFT_MINUTES + 1) * 60_000, store), null);
    assert.equal(store.data.size, 0);
  });

  it("ignores a broken or tampered entry", () => {
    const store = memoryStore();
    store.setItem("awsp_booking_draft", "{not json");
    assert.equal(loadDraft(Date.now(), store), null);
    store.setItem(
      "awsp_booking_draft",
      JSON.stringify({ savedAt: Date.now(), picked: { iso: "28 Dec", slotId: 5 } }),
    );
    assert.equal(loadDraft(Date.now(), store)?.picked, undefined);
  });

  it("is wiped by Start over / a finished booking, photo included", () => {
    const store = memoryStore();
    saveDraft({ form }, Date.now(), store);
    store.setItem("awsp_booking_draft_photo", JSON.stringify({ savedAt: Date.now(), name: "id.jpg", type: "image/jpeg", data: "data:image/jpeg;base64,AAEC" }));
    clearDraft(store);
    assert.equal(store.data.size, 0);
  });

  it("puts a kept photo back as a file", () => {
    const store = memoryStore();
    store.setItem(
      "awsp_booking_draft_photo",
      JSON.stringify({ savedAt: Date.now(), name: "id.jpg", type: "image/jpeg", data: "data:image/jpeg;base64,AAEC" }),
    );
    const file = loadDraftPhoto(Date.now(), store);
    assert.equal(file?.name, "id.jpg");
    assert.equal(file?.type, "image/jpeg");
    assert.equal(file?.size, 3);
  });

  it("reopens on the code box only while the emailed code is good (10 minutes)", () => {
    const now = 1_800_000_000_000;
    assert.equal(codeStillGood({ savedAt: now, codeSentAt: now - 9 * 60_000 }, now), true);
    assert.equal(codeStillGood({ savedAt: now, codeSentAt: now - 11 * 60_000 }, now), false);
    assert.equal(codeStillGood({ savedAt: now, codeSentAt: null }, now), false);
    assert.equal(codeStillGood(null, now), false);
  });

  it("does nothing without storage (refused in some in-app browsers)", () => {
    saveDraft({ form }, Date.now(), null);
    assert.equal(loadDraft(Date.now(), null), null);
  });
});
