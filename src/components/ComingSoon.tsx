export function ComingSoon({ title }: { title: string }) {
  return (
    <section className="space-y-2">
      <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
      <p className="text-slate-600">Coming soon.</p>
    </section>
  );
}
