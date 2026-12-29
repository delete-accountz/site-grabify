/***
 * tailwind.config.js - Custom color configuration for the corporate look
 * 
 * Color palette designed to mimic a legitimate error page while
 * maintaining the "corporate" aesthetic requested.
 * 
 * Colors used:
 * - Dark background gradients
 * - Neutral grays for text
 * - Error red accent (#ff6b35 / #ff8c42)
 * - Status colors for Discord embed (green/yellow/red)
 */

module.exports = {
  darkMode: ["class", "[data-theme='dark']"],
  content: [
    "./app/**/*.{ts,tsx}",
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Corporate neutral palette
        background: "var(--background, #0f0f23)",
        foreground: "var(--foreground, #ffffff)",
        card: "var(--card, #1a1a3e)",
        "card-foreground": "var(--card-foreground, #f1f5f9)",
        popover: "var(--popover, #16162f)",
        "popover-foreground": "var(--popover-foreground, #f1f5f9)",

        // Primary action colors
        primary: "var(--primary, #3b82f6)",
        "primary-foreground": "var(--primary-foreground, #ffffff)",

        // Accent color for error/disguise
        accent: "var(--accent, #ff6b35)",
        "accent-surface": "var(--accent-surface, #feebdc)",

        // Status colors (mapped to Discord embed colors)
        success: "var(--success, #10b981)",
        warning: "var(--warning, #f59e0b)",
        error: "var(--error, #ef4444)",

        // Neutral grays
        gray: {
          50: "#f8fafc",
          100: "#f1f5f9",
          200: "#e2e8f0",
          300: "#cbd5e1",
          400: "#94a3b8",
          500: "#64748b",
          600: "#475569",
          700: "#334155",
          800: "#1e293b",
          900: "#0f172a",
          950: "#020617",
        },

        // Custom error colors from the disguise
        errorLight: "#ff6b35",
        errorMedium: "#ff8c42",
        errorDark: "#ea580c",
      },
      fontFamily: {
        sans: ["'Segoe UI'", "Arial", "Helvetica", "sans-serif"],
        mono: ["'SF Mono'", "Menlo", "Monaco", "monospace"],
      },
      borderRadius: {
        lg: "12px",
        md: "8px",
        sm: "4px",
      },
    },
  },
  plugins: [],
};