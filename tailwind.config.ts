import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        // Monochrome base: near-black ink for text and main buttons
        ink: '#18181B',
        // Pastel blue marks whatever is selected or highlighted
        accent: {
          DEFAULT: '#D6E6FF',
          soft: '#EEF4FF',
          line: '#A9C6FA',
          ink: '#0B1B3A',
        },
      },
    },
  },
  plugins: [],
}

export default config
