import type { Metadata } from "next";
import { RoleGuides } from "@/components/guides/role-guides";

export const metadata: Metadata = { title: "Role guides" };

export default function Page() {
  return <RoleGuides />;
}
