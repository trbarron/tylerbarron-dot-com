import type { ReactNode } from 'react';
import Footer from '~/components/footer';
import { Navbar } from '~/components/navbar';

interface PageProps {
  children: ReactNode;
  /** Layout of the content between the navbar and the footer. */
  className?: string;
  /** Covers the site's background, on pages that don't show it. */
  background?: 'black' | 'white';
}

const BACKGROUNDS = { black: 'bg-black', white: 'bg-white' };

/**
 * A page's frame: navbar, content and footer, at least as tall as the window.
 * Dialogs go beside it, not in it.
 *
 * @example
 * <Page className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4">…</Page>
 */
export default function Page({ children, className = '', background }: PageProps) {
  return (
    <div className={`relative z-10 flex min-h-screen flex-col ${background ? BACKGROUNDS[background] : ''}`}>
      <Navbar />
      <main className={`flex-grow ${className}`}>{children}</main>
      <Footer />
    </div>
  );
}
