import { Playfair_Display, Lato } from "next/font/google";
import "./globals.css";
import "../src/index.css";
import Providers from "./providers";

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: '--font-playfair'
});

const lato = Lato({
  subsets: ["latin"],
  weight: ["100", "300", "400", "700", "900"],
  variable: '--font-lato'
});

export const metadata = {
  title: "WeTalk",
  description: "A modern social media platform",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${playfair.variable} ${lato.variable}`}>
      <body className="font-body">
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
