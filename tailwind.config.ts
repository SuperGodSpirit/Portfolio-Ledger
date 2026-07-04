import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Outfit", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        ledger: {
          ink: "#101418",
          panel: "#151a1f",
          line: "#2a3038",
          green: "#3fd18b",
          red: "#ef4444",
          amber: "#f5b84b",
          blue: "#3b82f6",
          gray: "#8793a3",
          steel: "#dce2ea",
          input: "#11171d",
          muted: "#596574",
          label: "#c1cad6",
          error: {
            bg: "#2a1718",
            border: "#5b3232",
            text: "#ffb5b5"
          }
        },
      },
      boxShadow: {
        ledger: "0 24px 80px rgba(0, 0, 0, 0.32)",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(20px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "shimmer": {
          "100%": { transform: "translateX(100%)" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.5s ease-out forwards",
        "shimmer": "shimmer 2s infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
