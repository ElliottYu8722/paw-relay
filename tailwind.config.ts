import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ivory: {
          50: "#FCFAF6",
          100: "#F7F3EB",
          200: "#EFE8DA",
        },
        tealcare: {
          50: "#EFFAF8",
          100: "#D5F2EC",
          200: "#AEE4DA",
          500: "#1D8A7E",
          600: "#146E65",
          700: "#105851",
          800: "#0E4641",
          900: "#0B3734",
        },
        triage: {
          red: "#D9383A",
          redBg: "#FEF2F2",
          amber: "#D9820B",
          amberBg: "#FFFBEB",
          green: "#168A56",
          greenBg: "#ECFDF5",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-noto-sans-tc)",
          "-apple-system",
          "BlinkMacSystemFont",
          "PingFang TC",
          "Microsoft JhengHei",
          "sans-serif",
        ],
      },
      boxShadow: {
        soft: "0 2px 14px -2px rgba(15, 52, 48, 0.06), 0 1px 4px -1px rgba(15, 52, 48, 0.04)",
        card: "0 8px 30px -6px rgba(15, 52, 48, 0.08), 0 2px 8px -2px rgba(15, 52, 48, 0.04)",
      },
    },
  },
  plugins: [],
};

export default config;
