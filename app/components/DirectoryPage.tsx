import type { ReactNode } from 'react';
import { Navbar } from '~/components/Navbar';
import Footer from '~/components/Footer';

export default function DirectoryPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <Navbar />
      <main className="font-neo relative z-10 flex w-full justify-center py-10 sm:py-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 left-1/2 z-0 w-[min(100%,1024px)] -translate-x-1/2 bg-white"
        />
        <div className="relative z-10 flex w-full max-w-5xl flex-col items-center px-4 sm:px-8">
          <h1 className="font-neo mb-12 inline-block border-b-8 border-black bg-white px-4 pb-2 text-4xl font-extrabold tracking-tighter text-black uppercase lg:text-5xl">
            {title}
          </h1>
          {children}
        </div>
      </main>
      <Footer />
    </>
  );
}
