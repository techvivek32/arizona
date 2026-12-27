import { audit } from "@/lib/audit";
import { requireAdminPage } from "@/lib/auth";
import type { Metadata } from "next";
import UsersTable from "@/components/admin/UsersTable";
import { listUserRows } from "@/lib/repo";

export const metadata: Metadata = { title: "Patients — Admin" };
export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const admin = await requireAdminPage();
  const users = await listUserRows();
  await audit(admin, "patients.list");

  return (
    <div>
      <h1 className="font-display text-[1.9rem] font-semibold">Patients</h1>
      <p className="mt-1 text-plum-soft">
        Everyone who booked or registered on the site, with or without an account. Visits already moved
        to the Archive are counted too.
      </p>
      <UsersTable initial={users} />
    </div>
  );
}
