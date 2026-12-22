/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // A small, deliberate palette used throughout the app.
        // "ink" is near-black for text (high contrast on white),
        // "brand" is the primary action color, "accent" is used sparingly
        // for likes/highlights, and "surface"/"muted" are backgrounds.
        ink: "rgb(var(--color-ink) / <alpha-value>)",
        brand: {
          DEFAULT: "rgb(var(--color-brand) / <alpha-value>)",
          fill: "rgb(var(--color-brand-fill) / <alpha-value>)",
          dark: "rgb(var(--color-brand-dark) / <alpha-value>)",
          light: "rgb(var(--color-brand-light) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "rgb(var(--color-accent) / <alpha-value>)",
          fill: "rgb(var(--color-accent-fill) / <alpha-value>)",
          light: "rgb(var(--color-accent-light) / <alpha-value>)",
        },
        surface: "rgb(var(--color-surface) / <alpha-value>)",
        muted: "rgb(var(--color-muted) / <alpha-value>)",
        border: "rgb(var(--color-border) / <alpha-value>)",
        subtext: "rgb(var(--color-subtext) / <alpha-value>)",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
