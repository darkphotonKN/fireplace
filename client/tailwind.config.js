/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ['class'],
  content: [
    './pages/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './app/**/*.{ts,tsx}',
    './src/**/*.{ts,tsx}',
  ],
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: {
        '2xl': '1400px',
      },
    },
    extend: {
      // Every Tailwind text-* utility is bumped +2px from its default size
      // (lineHeight bumped proportionally). This applies globally: card titles,
      // inputs, placeholders, body text, badges, etc. — every text element
      // inside a card or anywhere else picks up the new scale automatically.
      // Defaults were: xs 12/16, sm 14/20, base 16/24, lg 18/28, xl 20/28,
      //                2xl 24/32, 3xl 30/36, 4xl 36/40, 5xl 48, 6xl 60.
      fontSize: {
        xs: ['14px', { lineHeight: '18px' }],
        sm: ['16px', { lineHeight: '22px' }],
        base: ['18px', { lineHeight: '26px' }],
        lg: ['20px', { lineHeight: '30px' }],
        xl: ['22px', { lineHeight: '30px' }],
        '2xl': ['26px', { lineHeight: '34px' }],
        '3xl': ['32px', { lineHeight: '38px' }],
        '4xl': ['38px', { lineHeight: '42px' }],
        '5xl': ['50px', { lineHeight: '1' }],
        '6xl': ['62px', { lineHeight: '1' }],
        '7xl': ['74px', { lineHeight: '1' }],
        '8xl': ['98px', { lineHeight: '1' }],
        '9xl': ['130px', { lineHeight: '1' }],
        // The note page's body (FS-PGG2N R49): a reading size between sm and
        // base, with room between the lines for long writing.
        note: ['17px', { lineHeight: '1.75' }],
      },
      // Off Tailwind's 5-step opacity scale, so it has to be named here or
      // `text-foreground/88` (a note's text, FS-PGG2N R47) emits no CSS at all.
      opacity: {
        88: '0.88',
      },
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        // Carries its own alpha (both themes); no `/opacity` modifier.
        scrim: 'hsl(var(--scrim))',
        // A note's surface and nothing else (FS-PGG2N R46): `bg-note-paper`.
        'note-paper': 'hsl(var(--note-paper))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        action: {
          DEFAULT: 'hsl(var(--action))',
          foreground: 'hsl(var(--action-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
      },
      // Card grids (FS-49CQ2 R12–R13): as many columns as fit the width the
      // grid actually gets beside the sidebar, never narrower than 18rem; below
      // 18rem the one column shrinks to the container. The minimum lives only
      // here. auto-fill (not auto-fit) keeps empty trailing tracks, accepted.
      gridTemplateColumns: {
        cards: 'repeat(auto-fill, minmax(min(100%, 18rem), 1fr))',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
        // Theme-dependent shape (globals.css): pills and 16px tiles in light,
        // the old rounded-md / rounded-lg in dark.
        control: 'var(--fp-radius-control)',
        tile: 'var(--fp-radius-tile)',
      },
      boxShadow: {
        // A tile's lift: none in light (x.ai's tiles sit flat on the page),
        // shadow-sm in dark as before.
        tile: 'var(--fp-shadow-tile)',
      },
      keyframes: {
        'accordion-down': {
          from: { height: 0 },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: 0 },
        },
        // Entrance animation for newly added checklist items.
        // Slides down + fades in + a soft orange "halo" pulse so the
        // user sees exactly where the new task landed in the list.
        fadeIn: {
          '0%': {
            opacity: '0',
            transform: 'translateY(-8px)',
            boxShadow: '0 0 0 0 rgba(247, 111, 83, 0)',
          },
          '40%': {
            opacity: '1',
            transform: 'translateY(0)',
            boxShadow: '0 0 0 4px rgba(247, 111, 83, 0.18)',
          },
          '100%': {
            opacity: '1',
            transform: 'translateY(0)',
            boxShadow: '0 0 0 0 rgba(247, 111, 83, 0)',
          },
        },
        // Section entrance for the logged-out landing tour. Deliberately NOT
        // `fadeIn` above: that one communicates *where a new task landed* and
        // carries a coral halo for exactly that reason. This one is ambient —
        // it rises the section into place and says nothing.
        riseIn: {
          '0%': { opacity: '0', transform: 'translateY(16px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        // A parent's children coming back when it expands (FS-0007 R5.6). The
        // row grows up from its padding while fading in, so the rows below
        // slide down instead of jumping. No fill mode: the height cap is gone
        // the moment it ends, so tall rows are never clipped afterwards.
        groupReveal: {
          '0%': { opacity: '0', maxHeight: '0' },
          '100%': { opacity: '1', maxHeight: '5rem' },
        },
        // A step joining or leaving a fit-first milestone card's drawn rows
        // (FS-FSFEC R74): the row's one grid track opens from nothing while it
        // fades in and settles down, so the rows around it slide rather than
        // jump. foldOut is the same in reverse and holds its end until the row
        // is removed. The lift lives on the row's inner box (rowLiftIn/Out) so
        // it never fights the drag transform on the row itself.
        foldIn: {
          '0%': { gridTemplateRows: '0fr', opacity: '0' },
          '100%': { gridTemplateRows: '1fr', opacity: '1' },
        },
        foldOut: {
          '0%': { gridTemplateRows: '1fr', opacity: '1' },
          '100%': { gridTemplateRows: '0fr', opacity: '0' },
        },
        rowLiftIn: {
          '0%': { transform: 'translateY(-6px)' },
          '100%': { transform: 'translateY(0)' },
        },
        rowLiftOut: {
          '0%': { transform: 'translateY(0)' },
          '100%': { transform: 'translateY(-6px)' },
        },
        // A card's chip or overflow count changing (R74): one soft pop.
        countPulse: {
          '0%': { transform: 'scale(1)' },
          '40%': { transform: 'scale(1.18)' },
          '100%': { transform: 'scale(1)' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        // ease-out-quint curve for a modern, snappy settle
        fadeIn: 'fadeIn 600ms cubic-bezier(0.22, 1, 0.36, 1) both',
        riseIn: 'riseIn 400ms cubic-bezier(0.16, 1, 0.3, 1) both',
        groupReveal: 'groupReveal 200ms cubic-bezier(0.22, 1, 0.36, 1)',
        // FOLD_MS in lib/useFoldMotion.ts; keep the two in step.
        foldIn: 'foldIn 300ms cubic-bezier(0.22, 1, 0.36, 1)',
        foldOut: 'foldOut 300ms cubic-bezier(0.4, 0, 0.2, 1) forwards',
        rowLiftIn: 'rowLiftIn 300ms cubic-bezier(0.22, 1, 0.36, 1)',
        rowLiftOut: 'rowLiftOut 300ms cubic-bezier(0.4, 0, 0.2, 1) forwards',
        countPulse: 'countPulse 260ms cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};
