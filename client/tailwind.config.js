/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#131118',
        surface: '#1C1924',
        elevated: '#262230',
        roseAccent: '#B87D9B',
        spicyAccent: '#D66868',
        alabaster: '#EDEAEF',
        heather: '#968FA1',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
