import fs from 'node:fs';
import path from 'node:path';

const OUT_PATH = path.resolve('public/data/asteroids.json');

function formatDateIso(date) {
  return date.toISOString().slice(0, 10);
}

async function main() {
  const apiKey = process.env.NASA_API_KEY?.trim();
  if (!apiKey) {
    console.error('Erro: variável NASA_API_KEY não configurada no ambiente.');
    process.exit(1);
  }

  const start = new Date();
  const end = new Date(start.getTime() + 3 * 24 * 60 * 60 * 1000);
  const startDate = formatDateIso(start);
  const endDate = formatDateIso(end);

  const url = new URL('https://api.nasa.gov/neo/rest/v1/feed');
  url.searchParams.set('start_date', startDate);
  url.searchParams.set('end_date', endDate);
  url.searchParams.set('api_key', apiKey);

  const res = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    console.error(`Falha ao consultar NASA NeoWs: HTTP ${res.status}`);
    process.exit(1);
  }

  const payload = await res.json();
  const byDate = payload.near_earth_objects || {};
  const items = [];

  for (const dateKey of Object.keys(byDate)) {
    const list = Array.isArray(byDate[dateKey]) ? byDate[dateKey] : [];
    for (const neo of list) {
      const approach = Array.isArray(neo.close_approach_data)
        ? neo.close_approach_data[0]
        : null;
      if (!approach) continue;

      const missDistanceKm = Number(approach.miss_distance?.kilometers);
      const missDistanceLunar = Number(approach.miss_distance?.lunar);
      const velocityKmh = Number(approach.relative_velocity?.kilometers_per_hour);
      const diamMin = Number(neo.estimated_diameter?.meters?.estimated_diameter_min);
      const diamMax = Number(neo.estimated_diameter?.meters?.estimated_diameter_max);

      if (
        !Number.isFinite(missDistanceKm) ||
        !Number.isFinite(missDistanceLunar) ||
        !Number.isFinite(velocityKmh)
      ) {
        continue;
      }

      const rawUrl = typeof neo.nasa_jpl_url === 'string' ? neo.nasa_jpl_url : '';
      const nasaUrl = rawUrl.startsWith('https://') ? rawUrl : undefined;

      items.push({
        id: String(neo.id || neo.neo_reference_id || neo.name).slice(0, 48),
        name: String(neo.name || 'Asteroide').slice(0, 80),
        closeApproachDate: String(approach.close_approach_date || dateKey).slice(0, 24),
        closeApproachFull: typeof approach.close_approach_date_full === 'string'
          ? approach.close_approach_date_full.slice(0, 40)
          : undefined,
        missDistanceKm: Math.round(missDistanceKm),
        missDistanceLunar: Math.round(missDistanceLunar * 100) / 100,
        velocityKmh: Math.round(velocityKmh),
        diameterMinM: Number.isFinite(diamMin) ? Math.round(diamMin) : 0,
        diameterMaxM: Number.isFinite(diamMax) ? Math.round(diamMax) : 0,
        hazardous: Boolean(neo.is_potentially_hazardous_asteroid),
        nasaUrl,
      });
    }
  }

  items.sort((a, b) => a.missDistanceKm - b.missDistanceKm);
  const topItems = items.slice(0, 20);

  const output = {
    updatedAt: new Date().toISOString(),
    source: 'nasa-neows',
    count: topItems.length,
    items: topItems,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`Atualizado asteroids.json com ${topItems.length} asteroides (${startDate} a ${endDate}).`);
}

main().catch((err) => {
  console.error('Erro inesperado ao atualizar asteroides:', err.message);
  process.exit(1);
});
