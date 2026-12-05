import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import type { DescriptionDestination, MarketListing } from "../lib/descriptionJourney";

const listingsUrl = "/greenhouse-ireland-listings-2026-12-04.csv";
const initialLimit = 8;

function readListings(csv: string): MarketListing[] {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  if (header !== "employer,title,location,geography,role_family,greenhouse_id,original_url,checked_at_dublin") {
    throw new Error("Missing listing columns");
  }
  return lines.map(line => {
    const fields = [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^",]*))/g)]
      .map(([, quoted, plain]) => (quoted?.replaceAll('""', '"') ?? plain).trim());
    const [employer, title, location, , role, , url] = fields;
    if (fields.length !== 8 || !employer || !title || new URL(url).protocol !== "https:") {
      throw new Error("Invalid listing");
    }
    return { employer, title, location, role, url };
  });
}

const areas = [
  ["Dublin", 119],
  ["Elsewhere in Ireland", 2],
  ["Ireland-wide or city unspecified", 21],
] as const;

export default function MarketSnapshot({ onUseDescription }: {
  onUseDescription: (destination: DescriptionDestination, text: string, listing: MarketListing) => void;
}) {
  const total = areas.reduce((sum, [, count]) => sum + count, 0);
  const [open, setOpen] = useState(false);
  const [listings, setListings] = useState<MarketListing[] | null>();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(initialLimit);
  const [selected, setSelected] = useState<MarketListing | null>(null);
  const [description, setDescription] = useState("");
  useEffect(() => {
    if (!open || listings !== undefined) return;
    const controller = new AbortController();
    fetch(listingsUrl, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("Listing download failed");
        return response.text();
      })
      .then(csv => setListings(readListings(csv)))
      .catch(() => { if (!controller.signal.aborted) setListings(null); });
    return () => controller.abort();
  }, [open, listings]);
  const search = query.trim().toLowerCase();
  const matches = (listings || []).filter(listing =>
    `${listing.title} ${listing.employer} ${listing.location} ${listing.role}`.toLowerCase().includes(search),
  );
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
      <a className="button-secondary" href={listingsUrl} download>
        <Download size={16} aria-hidden="true" /> Download listings and source links
      </a>
      <details onToggle={event => {
        setOpen(event.currentTarget.open);
        if (event.currentTarget.open && listings === null) setListings(undefined);
      }}>
        <summary>Browse listings and analyse a job description</summary>
        {listings === undefined && <p role="status">Loading listings…</p>}
        {listings === null && <p role="status">Listings could not load. Use the CSV above or reopen this section to try again.</p>}
        {listings && <>
          <label className="field">Search listings
            <input type="search" value={query} onChange={event => {
              setQuery(event.target.value);
              setLimit(initialLimit);
            }} placeholder="Title, employer, role or location" />
          </label>
          <p className="caption" role="status">{matches.length} matching listings</p>
          {matches.length > 0 && <div className="table-wrap">
            <table>
              <thead><tr><th scope="col">Job</th><th scope="col">Employer and location</th><th scope="col">Analyse</th></tr></thead>
              <tbody>
                {matches.slice(0, limit).map(listing => <tr key={listing.url}>
                  <th scope="row"><a className="text-link" href={listing.url} target="_blank" rel="noreferrer">{listing.title}</a></th>
                  <td>{listing.employer} · {listing.location}</td>
                  <td><button className="button-small" aria-label={`Select ${listing.title} at ${listing.employer}`}
                    onClick={() => {
                      setSelected(listing);
                      setDescription("");
                      requestAnimationFrame(() => document.getElementById("market-job-description")?.focus());
                    }}>Select listing</button></td>
                </tr>)}
              </tbody>
            </table>
          </div>}
          {matches.length > limit && <button className="button-small" onClick={() => setLimit(limit + initialLimit)}>Show more listings</button>}
        </>}
        {selected && <div className="description-source">
          <h3>{selected.title}</h3>
          <a className="text-link" href={selected.url} target="_blank" rel="noreferrer">Open original posting</a>
          <p>Copy the description you want to analyse from the employer’s page. Check there whether the vacancy is still open.</p>
          <label className="field" htmlFor="market-job-description">Paste the job description</label>
          <textarea id="market-job-description" rows={5} maxLength={30000} value={description}
            onChange={event => setDescription(event.target.value)} />
          <div className="action-row">
            <button className="button-secondary" disabled={!description.trim()}
              onClick={() => onUseDescription("diagnostic", description, selected)}>Open in JD Diagnostic</button>
            <button className="button-secondary" disabled={!description.trim()}
              onClick={() => onUseDescription("readiness", description, selected)}>Open in Readiness Studio</button>
          </div>
        </div>}
      </details>
    </section>
  );
}
