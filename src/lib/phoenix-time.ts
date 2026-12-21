/** "Dec 21, 3:05 PM" in the practice's time zone (Arizona has no DST). */
export function phoenixDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/Phoenix",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
