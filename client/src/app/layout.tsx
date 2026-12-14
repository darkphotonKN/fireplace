import type { Metadata } from 'next';
import { Caveat, JetBrains_Mono, Lora } from 'next/font/google';
import './globals.css';
import LayoutWrapper from '@/components/LayoutWrapper';
import LayoutContent from '@/components/LayoutContent';
import { EntitlementsProvider } from '@/context/EntitlementsContext';
import { SIDEBAR_HEAD_SCRIPT } from '@/lib/sidebarState';

// Lora is a variable font, so there's no weight list: body text at 400 and
// headings at 700 all come from the one file.
const lora = Lora({
  subsets: ['latin'],
  // The add-bar placeholder is italic, and since notes went upright on paper
  // (FS-PGG2N R50) it is the face's only user; without this next/font ships
  // only the roman and the browser fakes a slant.
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-lora',
});

// The drawing editor's Hand face (FS-KP5R3 R107): one variable file, latin only. Not
// preloaded, so a page that never draws in it never fetches it.
const caveat = Caveat({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-caveat',
});

// The drawing editor's Code face: monospace, one variable file, latin only, not preloaded for the
// same reason as Caveat.
const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-jetbrains-mono',
});

export const metadata: Metadata = {
  title: 'Fireplace',
  description:
    'Organize your learning journey and development projects in one place',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${lora.variable} ${caveat.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                var theme = localStorage.getItem('theme') || 'dark';
                if (theme === 'dark') {
                  document.documentElement.classList.add('dark');
                }
              })();
            `,
          }}
        />
        {/* Paint the remembered sidebar state before first paint (FS-S6WVY R5). */}
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_HEAD_SCRIPT }} />
      </head>
      <body className={lora.className}>
        <LayoutWrapper>
          {/* Inside LayoutWrapper: it reads the signed-in user from AuthProvider (FS-Y3QMN R31). */}
          <EntitlementsProvider>
            <LayoutContent>{children}</LayoutContent>
          </EntitlementsProvider>
        </LayoutWrapper>
      </body>
    </html>
  );
}
