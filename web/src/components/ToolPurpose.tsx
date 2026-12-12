export default function ToolPurpose({ children }: { children: string }) {
  return <section className="tool-purpose" aria-labelledby="tool-purpose-heading">
    <h2 id="tool-purpose-heading">What is this tool for?</h2>
    <p>{children}</p>
  </section>;
}
