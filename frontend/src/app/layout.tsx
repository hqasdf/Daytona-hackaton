import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "StartupOS — Mission Control",
  description: "An autonomous startup development workspace for research, planning, development and verification.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
