"use client";

import { useEffect } from "react";
import { countAdStep } from "@/lib/ad-steps";

/** On /book for visitors from a Meta ad: adds 1 to today's visits for that ad. */
export default function AdVisit() {
  useEffect(() => countAdStep("visit"), []);
  return null;
}
