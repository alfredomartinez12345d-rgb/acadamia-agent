import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Academia · Panel",
  description: "Panel de coordinación y asistente de WhatsApp para escuelas de pádel y tenis",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <header className="topbar">
          <span className="brand">Academia</span>
          <nav>
            <Link href="/">Panel</Link>
            <Link href="/chat">Simulador de WhatsApp</Link>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
