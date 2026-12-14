import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "LearnConfident CRM", description: "Sales, marketing and student management for LearnConfident" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body>{children}</body></html>);
}
