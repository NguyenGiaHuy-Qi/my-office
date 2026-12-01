import http from 'node:http';

async function main() {
  console.log('--- Probing Web UI on port 4311 ---');

  // 1. Root HTML
  const res = await fetch('http://127.0.0.1:4311/');
  const html = await res.text();
  console.log('Root HTML status:', res.status, 'HTML length:', html.length);

  // Extract all stylesheets and scripts
  const cssRegex = /href="(\/_next\/static\/[^"]+\.css)"/g;
  const jsRegex = /src="(\/_next\/static\/[^"]+\.js)"/g;
  const cssUrls = [];
  const jsUrls = [];
  let m;
  while ((m = cssRegex.exec(html)) !== null) cssUrls.push(m[1]);
  while ((m = jsRegex.exec(html)) !== null) jsUrls.push(m[1]);

  console.log(`Found ${cssUrls.length} CSS files and ${jsUrls.length} JS scripts.`);

  let allOk = true;
  for (const u of cssUrls) {
    const r = await fetch('http://127.0.0.1:4311' + u);
    const text = await r.text();
    console.log(`  CSS: ${u} -> Status ${r.status} (${text.length} bytes, type: ${r.headers.get('content-type')})`);
    if (r.status !== 200) allOk = false;
  }

  for (const u of jsUrls.slice(0, 5)) {
    const r = await fetch('http://127.0.0.1:4311' + u);
    console.log(`  JS: ${u} -> Status ${r.status} (type: ${r.headers.get('content-type')})`);
    if (r.status !== 200) allOk = false;
  }

  // 2. Stream probe
  console.log('\n--- Probing SSE /stream via port 4311 ---');
  const sseReq = http.get('http://127.0.0.1:4311/stream', (sseRes) => {
    console.log('  SSE Status:', sseRes.statusCode, 'Content-Type:', sseRes.headers['content-type']);
    sseRes.on('data', (chunk) => {
      console.log('  SSE Data chunk received:', chunk.toString().slice(0, 80).replace(/\n/g, ' '));
      sseReq.destroy();
    });
  });

  await new Promise((resolve) => setTimeout(resolve, 1500));

  // 3. Invariants check
  console.log('\n--- Verifying Invariants ---');
  const trialRes = await fetch('http://127.0.0.1:4311/api/trial-monitor/status');
  const trialData = await trialRes.json();
  console.log('  Trial status ok:', trialData.ok);
  console.log('  Trial uptime:', trialData.status?.uptimeSeconds, 'seconds');
  console.log('  Snapshots count:', trialData.metrics?.collectionCount ?? trialData.status?.snapshotsCount);
  console.log('  Active alerts:', trialData.alerts?.length ?? 0);

  if (allOk) {
    console.log('\n>>> ALL PORT 4311 UI ASSET CHECKS PASSED <<<');
  } else {
    console.error('\n>>> SOME ASSETS FAILED <<<');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

