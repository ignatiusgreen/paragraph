/** Shown at once when moving between sections, while the page's data is fetched. */
export default function Loading() {
  return (
    <div className="page-loading" role="status" aria-label="Loading">
      <div className="pl-hero" />
      <div className="pl-row"><div /><div /><div /></div>
      <div className="pl-wide" />
    </div>
  );
}
