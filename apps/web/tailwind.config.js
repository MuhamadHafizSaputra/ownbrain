/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#191919',
        sidebar: '#202020',
        surface: '#252525',
        elevated: '#2f2f2f',
        border: '#2e2e2e',
      },
    },
  },
  plugins: [],
};
