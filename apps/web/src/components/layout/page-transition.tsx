export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <div data-page-transition className="min-h-full w-full min-w-0">
      {children}
    </div>
  );
}
