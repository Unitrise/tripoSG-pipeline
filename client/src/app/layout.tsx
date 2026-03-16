import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SecDev Model Generator",
  description: "Professional 3D asset generation from text or image — powered by TripoSG",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        {children}
      </body>
    </html>
  );
}
