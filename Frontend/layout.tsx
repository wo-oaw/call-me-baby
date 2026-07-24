import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CallMeBaby | 가족 영상통화와 그림일기",
  description: "아이와 함께한 통화와 그림을 따뜻한 기록으로 남기는 CallMeBaby",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
