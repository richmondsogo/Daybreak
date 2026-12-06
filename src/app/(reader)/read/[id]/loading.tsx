export default function ArticleLoading() {
  return (
    <article
      aria-busy="true"
      aria-label="Loading article"
      className="mx-auto w-full max-w-[720px] py-12 px-6"
    >
      <header className="mb-12 space-y-4">
        <div className="space-y-2.5">
          <div className="h-9 w-11/12 rounded-md bg-muted/40 animate-pulse motion-reduce:animate-none" />
          <div className="h-9 w-3/4 rounded-md bg-muted/40 animate-pulse motion-reduce:animate-none" />
        </div>
        <div className="h-4 w-48 rounded-md bg-muted/30 animate-pulse motion-reduce:animate-none" />
      </header>

      <div className="space-y-6">
        <div className="space-y-2.5">
          <div className="h-4 w-full rounded-md bg-muted/30 animate-pulse motion-reduce:animate-none" />
          <div className="h-4 w-full rounded-md bg-muted/30 animate-pulse motion-reduce:animate-none" />
          <div className="h-4 w-5/6 rounded-md bg-muted/30 animate-pulse motion-reduce:animate-none" />
        </div>
        <div className="space-y-2.5">
          <div className="h-4 w-full rounded-md bg-muted/30 animate-pulse motion-reduce:animate-none" />
          <div className="h-4 w-11/12 rounded-md bg-muted/30 animate-pulse motion-reduce:animate-none" />
          <div className="h-4 w-4/5 rounded-md bg-muted/30 animate-pulse motion-reduce:animate-none" />
        </div>
        <div className="space-y-2.5">
          <div className="h-4 w-full rounded-md bg-muted/30 animate-pulse motion-reduce:animate-none" />
          <div className="h-4 w-2/3 rounded-md bg-muted/30 animate-pulse motion-reduce:animate-none" />
        </div>
      </div>
    </article>
  );
}
