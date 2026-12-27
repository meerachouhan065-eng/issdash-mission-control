/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Barlow Condensed', 'Inter', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        stardash: {
          bg: 'var(--bg)',
          panel: 'var(--panel)',
          panel2: 'var(--panel2)',
          line: 'var(--line)',
          line2: 'var(--line2)',
          text: 'var(--text)',
          muted: 'var(--muted)',
          dim: 'var(--dim)',
          alt: 'var(--alt)',
          speed: 'var(--spd)',
          vertical: 'var(--vs)',
          accel: 'var(--g)',
          mach: 'var(--mach)',
          grid: 'var(--grid)',
          ok: 'var(--ok)',
          warn: 'var(--warn)',
          bad: 'var(--bad)',
        },
        space: {
          bg: '#000000', panel: '#060709', panel2: '#07080A', border: '#1A1C22',
          cyan: '#00E5FF', orange: '#FF6B00', green: '#00E676', purple: '#A855F7', red: '#FF3B5C',
        },
      },
    },
  },
  plugins: [],
};
