import type { Metadata } from "next";
import { Overview } from "@/components/industry/Overview";

export const metadata: Metadata = { title: "Industries and macro · DCF Studio", description: "Which industries are healthy, where money is going, and where each one is likely to go." };

export default function IndustriesPage() {
  return <Overview />;
}
