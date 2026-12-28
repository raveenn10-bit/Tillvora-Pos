/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  safelist: ["btn-primary", "btn-plain", "btn-danger", "btn-ghost"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontSize: { tiny: ["0.75rem", "1.05rem"], xs: ["0.84rem", "1.2rem"], sm: ["0.94rem", "1.35rem"] },
      colors: {
        navy: {
          950: "#081222",
          900: "#0F1E36",
          800: "#162B4D",
          700: "#1E3A63",
        },
        brand: {
          500: "#2563EB",
          600: "#1D4ED8",
          400: "#38BDF8",
        },
      },
      fontFamily: {
        sans: [
          "Inter Variable",
          "Segoe UI",
          "Noto Sans Sinhala",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        mono: ["Cascadia Mono", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};
