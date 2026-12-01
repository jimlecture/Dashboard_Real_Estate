/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"Source Serif 4"', "Georgia", "Cambria", "serif"],
        sans: ["Inter", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        ink: {
          900: "#0F172A",
          700: "#334155",
          500: "#64748B",
        },
        academic: {
          bg: "#F8FAFC",
          card: "#FFFFFF",
          border: "#E2E8F0",
          blue: "#1D4ED8",
          teal: "#0F766E",
          amber: "#B45309",
          crimson: "#B91C1C",
          violet: "#6D28D9",
        },
      },
    },
  },
  plugins: [],
};
