import type { Metadata } from "next";
import { Sora } from "next/font/google";
import type { ReactNode } from "react";
import { Frame } from "@/components/frame";
import { THEME_SCRIPT } from "@/data/theme-script";
import { WorkspaceProvider } from "@/components/workspace";
import "./globals.css";
import "./work.css";
import "./website.css";
import "./motion.css";
import "./select.css";
import "./help.css";
import "./density.css";
import "./themes.css";

// Stand-in for Stolzl until Disrupt supplies the font files and licence.
const font = Sora({ subsets: ["latin"], variable: "--font-brand" });

export const metadata: Metadata = {
  title: { default: "Company Home · FoN Portal", template: "%s · FoN Portal" },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB" className={font.variable} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <a href="#content" className="skip-link">Skip to content</a>
        <WorkspaceProvider>
          <Frame>{children}</Frame>
        </WorkspaceProvider>
      </body>
    </html>
  );
}
