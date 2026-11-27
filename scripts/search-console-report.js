// Read-only Search Console report for obsidianridgelabs.com.
//
//   npm run gsc:report               last 28 days, ending 3 days ago (Search Console lags about two days)
//   npm run gsc:report -- --days=90
//
// Uses the service account through scripts/gsc.js with the read-only scope, so it cannot change anything.
// Query/page averages suggest investigations, not guaranteed ranking improvements.
// Keep full URLs: a domain property also includes subdomains with separate hosting.
import { loadGscCredentials, getGscAccessToken, resolveGscProperty, READ_SCOPE } from './gsc.js';

const daysArg = process.argv.find((a) => a.startsWith('--days='));
const days = daysArg ? Number(daysArg.slice(7)) : 28;
const isoDay = (offset) => {
  const pacificDay = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const date = new Date(`${pacificDay}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
};

async function main() {
  if (!Number.isInteger(days) || days < 1 || days > 480) {
    throw new Error('--days must be a whole number from 1 to 480.');
  }
  const credentials = loadGscCredentials();
  if (!credentials) {
    console.error('No Search Console credentials: set GSC_KEY_FILE, or put the key in ~/.config/gsc/. See docs/SEARCH-CONSOLE.md.');
    process.exit(2);
  }
  const token = await getGscAccessToken(credentials, READ_SCOPE);
  const property = await resolveGscProperty(token);
  if (!property) {
    console.error(`${credentials.clientEmail} has no access to obsidianridgelabs.com. Add it under Settings > Users and permissions.`);
    process.exit(1);
  }

  const endDate = isoDay(3);
  const startDate = isoDay(3 + days - 1);
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property.siteUrl)}/searchAnalytics/query`;
  const query = async (body) => {
    const rows = [];
    const rowLimit = 25000;
    for (let startRow = 0; ; startRow += rowLimit) {
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ startDate, endDate, type: 'web', dataState: 'final', ...body, rowLimit, startRow }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(`${res.status} ${json.error?.message ?? ''}`);
      const batch = json.rows ?? [];
      rows.push(...batch);
      if (batch.length < rowLimit || !body.dimensions.length) return rows;
    }
  };

  const [totals, pages, queries] = await Promise.all([
    query({ dimensions: [] }),
    query({ dimensions: ['page'] }),
    query({ dimensions: ['query', 'page'] }),
  ]);
  const t = totals[0] ?? { clicks: 0, impressions: 0, position: 0 };
  console.log(`\n${property.siteUrl} (${property.permission}), ${startDate} to ${endDate}`);
  console.log(`${t.clicks} clicks, ${t.impressions} impressions${t.impressions ? `, average position ${t.position.toFixed(1)}` : ''}\n`);

  if (pages.length) {
    console.log('Pages Google is showing:');
    for (const r of pages.sort((a, b) => b.impressions - a.impressions).slice(0, 10)) {
      console.log(`  ${String(r.impressions).padStart(5)} impr  ${String(r.clicks).padStart(3)} clk  pos ${r.position.toFixed(1).padStart(5)}  ${r.keys[0]}`);
    }
  }
  const act = queries.filter((r) => r.position >= 8 && r.position <= 30 && r.impressions >= 2).sort((a, b) => b.impressions - a.impressions).slice(0, 15);
  if (act.length) {
    console.log('\nReview these query/page candidates (average position 8 to 30):');
    for (const r of act) console.log(`  ${String(r.impressions).padStart(5)} impr  pos ${r.position.toFixed(1).padStart(5)}  ${JSON.stringify(r.keys[0])}  -> ${r.keys[1]}`);
  }
  console.log(`\nReturned ${pages.length} page rows and ${queries.length} query/page rows. Full URLs retain subdomain identity.`);
  console.log('Query rows are privacy-filtered and API-limited; their sums can differ from property totals. Average position is not a fixed ranking.');
  if (!pages.length && !queries.length) console.log('No search data in this window yet.');
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
