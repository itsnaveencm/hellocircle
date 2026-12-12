/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#000000',
        panel: '#0C0B10',
        surface: '#0C0B10',
        elevated: '#0C0B10',
        borderline: '#1E1B29',
        accent: '#C084FC',
        accentHover: '#D8B4FE',
        fling: '#A855F7',
        online: '#34D399',
        danger: '#F43F5E',
        ink: '#F4F4F5',
        muted: '#8E8A9E',
        roseAccent: '#C084FC',
        spicyAccent: '#A855F7',
        alabaster: '#F4F4F5',
        heather: '#8E8A9E',
      },
      fontFamily: {
        sans: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Space Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
        dot: ['"Silkscreen"', '"DotGothic16"', '"Space Mono"', 'monospace'],
      },
      borderRadius: {
        mech: '4px',
        'mech-lg': '6px',
      },
      transitionTimingFunction: {
        snap: 'cubic-bezier(0.2, 0, 0, 1)',
      },
      transitionDuration: {
        120: '120ms',
      },
    },
  },
  plugins: [],
};
