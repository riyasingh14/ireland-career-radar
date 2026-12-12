import { ArrowUpRight } from "lucide-react";
import BuilderContacts from "./BuilderContacts";

export default function BuilderNote() {
  return <section className="builder-note" id="builder" aria-labelledby="builder-title" tabIndex={-1}>
    <div className="builder-cell-heading">
      <img className="builder-avatar" src="/riya%20singh%20profile%20pic%20linkedin%20same.png" alt="" />
      <div><p className="builder-kicker">BUILT BY</p><h2 id="builder-title">Riya Singh<span>.</span></h2><p className="builder-focus">Business &amp; Data Analytics</p></div>
      <a className="builder-about" href="#/builder" aria-label="About Riya Singh"><ArrowUpRight size={19} /></a>
    </div>
    <BuilderContacts />
  </section>;
}
