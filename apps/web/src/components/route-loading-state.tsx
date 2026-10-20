type RouteLoadingStateProps = {
  title: string;
  description: string;
};

export function RouteLoadingState({ title, description }: RouteLoadingStateProps) {
  return (
    <main className="page-bg centered route-state-page" aria-busy="true">
      <section className="route-state-card" role="status" aria-live="polite">
        <span className="route-state-mark" aria-hidden="true" />
        <p className="kicker">Bagua Limpia</p>
        <h1>{title}</h1>
        <p>{description}</p>

        <div className="route-skeleton" aria-hidden="true">
          <span className="skeleton-line skeleton-line-wide" />
          <span className="skeleton-line" />
          <span className="skeleton-block" />
        </div>
        <span className="sr-only">El contenido está cargando.</span>
      </section>
    </main>
  );
}
