import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: "#FCFCFC",
        surface: "#FFFFFF",
        "surface-2": "#F5F5F5",
        "surface-3": "#EEEEEE",
        line: "#DEDEDE",
        "line-soft": "#EBEBEB",
        fg: "#111111",
        muted: "#535353",
        subtle: "#676767",
        accent: {
          DEFAULT: "#161616",
          400: "#282828",
          600: "#343434",
          700: "#0B0B0B",
          soft: "#EEEEEE",
        },
        money: {
          DEFAULT: "#105C49",
          400: "#105C49",
          600: "#084837",
          soft: "#EBF6F1",
        },
        pos: { DEFAULT: "#11724B", soft: "#E5F6EF" },
        neg: { DEFAULT: "#B32636", soft: "#FFF0F1" },
        warn: { DEFAULT: "#8C5206", soft: "#FFF4D9" },
        brand: {
          50: "#F5F5F5",
          100: "#EAEAEA",
          500: "#242424",
          600: "#171717",
          700: "#101010",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: [
          "var(--font-mono)",
          "ui-monospace",
          "SFMono-Regular",
          "monospace",
        ],
      },
      borderRadius: { xl: "0.625rem", "2xl": "0.8rem" },
      boxShadow: {
        panel: "0 1px 2px #00000004",
        "panel-hover": "0 4px 14px #0000000a",
        pop: "0 12px 38px #00000018",
        "glow-accent": "none",
        "glow-money": "none",
      },
      keyframes: {
        "fade-up": {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        shimmer: {
          from: { backgroundPosition: "200% 0" },
          to: { backgroundPosition: "-200% 0" },
        },
        "pulse-soft": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.55" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.35s cubic-bezier(0.2, 0.8, 0.2, 1) both",
        shimmer: "shimmer 1.8s linear infinite",
        "pulse-soft": "pulse-soft 2.4s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};

export default config;
