import { Download } from "lucide-react";

const areas = [
  ["Dublin", 119],
  ["Elsewhere in Ireland", 2],
  ["Ireland-wide or city unspecified", 21],
] as const;

export default function MarketSnapshot() {
  const total = areas.reduce((sum, [, count]) => sum + count, 0);
  return (
    <section className="panel" aria-labelledby="market-snapshot-heading">
      <h2 id="market-snapshot-heading">Ireland job market snapshot</h2>
      <p>
        <strong>{total} unique vacancies</strong> across 13 employer feeds checked on{" "}
        <time dateTime="2026-12-04T16:20:00Z">4 December 2026 at 16:20 Dublin time</time>.
      </p>
      <dl className="definition-list">
        {areas.map(([area, count]) => (
          <div key={area}>
            <dt>{area}</dt>
            <dd>{count}</dd>
          </div>
        ))}
      </dl>
      <p className="caption">
        Counts cover the employer feeds checked on that date. Open the original
        posting URLs in the download to check current availability.
      </p>
      <a className="button-secondary" href="/greenhouse-ireland-listings-2026-12-04.csv" download>
        <Download size={16} aria-hidden="true" /> Download listings and source links
      </a>
    </section>
  );
}
