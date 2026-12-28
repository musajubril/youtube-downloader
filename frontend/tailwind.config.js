/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: '#0B0D11',
        surface: '#12151C',
        elevated: '#181C26',
        border: '#252B3B',
        accent: {
          DEFAULT: '#FF3B5C',
          hover: '#FF5470',
          muted: 'rgba(255, 59, 92, 0.14)',
        },
      },
    },
  },
  plugins: [],
};
