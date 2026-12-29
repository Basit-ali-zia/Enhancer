/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#06070A',
        ink: {
          900: '#0A0C11',
          800: '#0E1117',
          700: '#13161E',
          600: '#191D27',
        },
        accent: {
          DEFAULT: '#8B7CFF',
          soft: '#A79BFF',
          mint: '#5EEAD4',
          amber: '#F3C778',
          rose: '#FB7185',
        },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        display: ['"Manrope Variable"', 'Manrope', '"Inter Variable"', 'sans-serif'],
        mono: ['"SFMono-Regular"', 'ui-monospace', 'Menlo', 'monospace'],
      },
      opacity: Object.fromEntries(
        Array.from({ length: 101 }, (_, index) => [index, String(index / 100)]),
      ),
      boxShadow: {
        panel: '0 24px 70px -32px rgba(0,0,0,0.9), inset 0 1px 0 rgba(255,255,255,0.04)',
        glow: '0 0 0 1px rgba(139,124,255,0.24), 0 12px 36px -12px rgba(139,124,255,0.45)',
      },
      keyframes: {
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(200%)' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '0.55' },
          '50%': { opacity: '1' },
        },
        'rise-in': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        shimmer: 'shimmer 2.2s ease-in-out infinite',
        'pulse-soft': 'pulse-soft 2.4s ease-in-out infinite',
        'rise-in': 'rise-in 0.4s ease-out both',
      },
    },
  },
  plugins: [],
};
