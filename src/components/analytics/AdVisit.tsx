"use client";

import { useEffect } from "react";
import { countAdStep, STAY_SECONDS } from "@/lib/ad-steps";

/**
 * On /book for visitors from a Meta ad: adds 1 to today's visits for that ad,
 * then to "stayed" once the page has been in front of them for 10 seconds,
 * and to "tapped to call" when they tap any phone number on it. The marker
 * lets the cookie notice wait its turn (see Analytics).
 */
export default function AdVisit() {
  useEffect(() => {
    countAdStep("visit");
    let seconds = 0;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      seconds += 1;
      if (seconds < STAY_SECONDS) return;
      window.clearInterval(timer);
      countAdStep("stay");
    }, 1000);
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[href^="tel:"]')) countAdStep("call");
    };
    document.addEventListener("click", onClick, true);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("click", onClick, true);
    };
  }, []);
  return <span hidden data-ad-visit />;
}
