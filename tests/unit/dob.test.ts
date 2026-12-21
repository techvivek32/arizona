/**
 * Dates of birth: stored YYYY-MM-DD, shown and typed MM-DD-YYYY
 * (src/lib/dob.ts).  npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatDob, maskDob, parseDob } from "@/lib/dob";

describe("date of birth format", () => {
  it("shows a stored date as MM-DD-YYYY", () => {
    assert.equal(formatDob("1990-05-14"), "05-14-1990");
    assert.equal(formatDob(""), "");
    assert.equal(formatDob(undefined), "");
    assert.equal(formatDob("not a date"), "not a date");
  });

  it("stores only complete, real dates", () => {
    assert.equal(parseDob("05-14-1990"), "1990-05-14");
    assert.equal(parseDob("02-29-2000"), "2000-02-29");
    assert.equal(parseDob("02-29-2001"), "");
    assert.equal(parseDob("02-30-1990"), "");
    assert.equal(parseDob("13-01-1990"), "");
    assert.equal(parseDob("05-14-199"), "");
    assert.equal(parseDob(""), "");
  });

  it("adds the dashes while typing", () => {
    assert.equal(maskDob("0"), "0");
    assert.equal(maskDob("05"), "05");
    assert.equal(maskDob("051"), "05-1");
    assert.equal(maskDob("0514"), "05-14");
    assert.equal(maskDob("05141990"), "05-14-1990");
    assert.equal(maskDob("05-14-19901"), "05-14-1990");
    assert.equal(maskDob("05a14"), "05-14");
  });

  it("turns a pasted or autofilled date into MM-DD-YYYY", () => {
    assert.equal(maskDob("1990-05-14"), "05-14-1990");
    assert.equal(maskDob("5/14/1990"), "05-14-1990");
    assert.equal(maskDob("05/04/1990"), "05-04-1990");
    assert.equal(maskDob(" 1990/5/4 "), "05-04-1990");
  });
});
