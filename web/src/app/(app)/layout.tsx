import React from "react";
import { getCurrentProfile } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";

export default async function ProtectedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await getCurrentProfile();

  return <AppShell profile={profile}>{children}</AppShell>;
}
