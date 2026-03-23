/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "#0d0d18",
        surface: "#0d0d18",
        surface_container: "#181826",
        surface_container_low: "#12121e",
        surface_container_high: "#1e1e2d",
        surface_container_highest: "#242434",
        surface_bright: "#2b2a3c",
        primary: "#b6a0ff",
        primary_dim: "#7e51ff",
        secondary: "#00e3fd",
        secondary_dim: "#00d4ec",
        tertiary: "#ff6c95",
        outline_variant: "#474754",
        on_surface: "#e9e6f7",
        on_surface_variant: "#aba9b9",
        on_primary: "#340090"
      },
      fontFamily: {
        display: ['Space Grotesk', 'sans-serif'],
        body: ['Manrope', 'sans-serif'],
      }
    },
  },
  plugins: [],
}
