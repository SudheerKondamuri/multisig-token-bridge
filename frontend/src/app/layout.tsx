import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CrossBridge — Cross-Chain Token Bridge",
  description:
    "Transfer ERC-20 tokens seamlessly between EVM-compatible testnets using a secure multi-signature validator bridge.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
