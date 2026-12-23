import type { Metadata } from "next";
import { Sora } from "next/font/google";
import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import { SideMenu } from "@/components/side-menu";
import { StaffOnly } from "@/components/staff-only";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import "./globals.css";
import "./work.css";

// Stand-in for Stolzl until Disrupt supplies the font files and licence.
const font = Sora({ subsets: ["latin"], variable: "--font-brand" });

export const metadata: Metadata = {
  title: { default: "Company Home · FoN Portal", template: "%s · FoN Portal" },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB" className={font.variable}>
      <body>
        <a href="#content" className="skip-link">Skip to content</a>
        <WorkspaceProvider>
          <SideMenu />
          <div className="main">
            <TopBar />
            <main id="content" tabIndex={-1} className="page">
              <StaffOnly>{children}</StaffOnly>
            </main>
          </div>
        </WorkspaceProvider>
        <button type="button" className="assistant" disabled title="Not built yet">
          <Icon name="brain" size={18} />
          Assistant
        </button>
      </body>
    </html>
  );
}
