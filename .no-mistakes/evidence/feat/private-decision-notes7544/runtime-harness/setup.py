from pathlib import Path
root=Path.cwd()
p=Path('~/taaruf/privateops/private-decision-notes7544/runtime.mjs').read_text()
p=p.replace("const evidence='~/taaruf/privateops/private-decision-notes7544';", "const evidence='~/.no-mistakes/evidence/01M8W3ZARXGMY54PCY12BVYHM3';")
p=p.replace("report.checks=['Real isolated", "report.checks=['Real isolated")
p=p.replace("report.verdict='pass';", "await extra({mut,query,publicClient,snapshot,apiFetch});report.verdict='pass';")
p=p.replace("const fixtureSource =", "const fixtureSource =")
# Include a separate synthetic state builder in copied backend only.
p=p.replace("await fs.writeFile(path.join(app,'convex/runtimeFixture.ts'),fixtureSource);", "await fs.writeFile(path.join(app,'convex/runtimeFixture.ts'),fixtureSource + await fs.readFile(path.join(root,'ops/decision-runtime-test/fixture.txt'),'utf8'));")
p=p.replace("try {\n  // A nonempty", """async function extra({mut,query,publicClient,snapshot}) {
 const run=await import('./scenarios.mjs');
 report.scenarios=await run.exercise({mut,query,publicClient,snapshot,assert,makeFunctionReference});
}
try {
  // A nonempty""")
Path('ops/decision-runtime-test/runtime.mjs').write_text(p)
