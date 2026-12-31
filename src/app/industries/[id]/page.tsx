import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IndustryDashboard } from "@/components/industry/IndustryDashboard";
import { findIndustry } from "@/lib/industry/universe";

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ symbols?: string | string[]; name?: string | string[] }>;
}
const one = (x?: string | string[]) => (Array.isArray(x) ? x[0] : x);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id } = await params;
  const s = await searchParams;
  return { title: `${findIndustry(id, one(s.symbols), one(s.name))?.name ?? "Industry"} · DCF Studio` };
}

export default async function IndustryPage({ params, searchParams }: Props) {
  const { id } = await params;
  const s = await searchParams;
  const def = findIndustry(id, one(s.symbols), one(s.name));
  if (!def) notFound();
  return <IndustryDashboard key={`${def.id}:${def.id === "custom" ? def.core.join() : ""}`} def={def} />;
}
