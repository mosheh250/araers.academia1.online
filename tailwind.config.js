/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#f0f4fa', 100: '#dbe4f2', 200: '#b8c9e4', 300: '#8aa5d1', 400: '#5b7db8',
          500: '#3d5f9c', 600: '#2c4880', 700: '#213866', 800: '#172a4f', 900: '#0f1d38', 950: '#0a1428',
        },
        alert: {
          50: '#fef2f2', 100: '#fee2e2', 500: '#e11d2e', 600: '#c8102e', 700: '#a50d26', 800: '#860b20',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 29, 56, 0.06), 0 1px 3px rgba(15, 29, 56, 0.08)',
      },
    },
  },
  plugins: [],
};
