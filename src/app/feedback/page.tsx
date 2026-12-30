import type { Metadata } from "next";
import { FeedbackScreen } from "@/components/feedback/list";

export const metadata: Metadata = { title: "Feedback" };

export default function Page() {
  return <FeedbackScreen />;
}
