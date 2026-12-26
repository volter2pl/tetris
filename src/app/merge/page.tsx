import type { Metadata } from "next";
import { MergeGame } from "@/components/merge/MergeGame";

export const metadata: Metadata = {
  title: "Lumen Merge",
  description: "Drop numbered blocks of light, merge equal ones and chase the next power of two.",
};

export default function MergePage() {
  return <MergeGame />;
}
