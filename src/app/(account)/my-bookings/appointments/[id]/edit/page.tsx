import type { Metadata } from "next";
import { notFound } from "next/navigation";
import EditBookingForm from "@/components/auth/EditBookingForm";
import { appointmentLabel } from "@/lib/appointment-label";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/lang-server";
import { patientView } from "@/lib/models";
import { getProviderReasons, getUserBooking, getVisitReasonCatalog, hasStarted } from "@/lib/repo";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: `Edit appointment details — ${site.name}`,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** My bookings → Edit details: the patient's own upcoming visit only. */
export default async function EditBookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) notFound();
  const booking = await getUserBooking(id, user.id, user.email);
  if (!booking) notFound();

  const [lang, reasonsByProvider, catalog] = await Promise.all([
    getLang(),
    getProviderReasons().catch(() => ({}) as Record<string, string[]>),
    getVisitReasonCatalog().catch(() => [] as string[]),
  ]);
  // This provider's visit reasons — and the current one, even if since unticked.
  const offered = (booking.providerId ? reasonsByProvider[booking.providerId] : null) ?? catalog;
  const reasons = offered.includes(booking.reason) ? offered : [booking.reason, ...offered];

  return (
    <EditBookingForm
      booking={patientView(booking)}
      hasIdPhoto={Boolean(booking.idPhotoId)}
      canEdit={booking.status === "confirmed" && !hasStarted(booking)}
      label={appointmentLabel(booking, lang)}
      reasons={reasons}
    />
  );
}
