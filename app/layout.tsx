import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "This site can't be reached",
  description: "The connection was reset.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <meta name="color-scheme" content="light" />
      </head>
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}