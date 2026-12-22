import { Antonio, JetBrains_Mono, Silkscreen, Space_Grotesk, VT323, Caveat } from "next/font/google";

export const fontSans = Space_Grotesk({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
export const fontMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });
export const fontCrt = VT323({ subsets: ["latin"], weight: "400", variable: "--font-crt", display: "swap" });
export const fontPixel = Silkscreen({ subsets: ["latin"], weight: "400", variable: "--font-pixel", display: "swap" });
export const fontCondensed = Antonio({ subsets: ["latin"], variable: "--font-condensed", display: "swap" });
export const fontHand = Caveat({ subsets: ["latin"], variable: "--font-hand", display: "swap" });

export const fontVariables = [fontSans, fontMono, fontCrt, fontPixel, fontHand, fontCondensed].map((font) => font.variable).join(" ");
