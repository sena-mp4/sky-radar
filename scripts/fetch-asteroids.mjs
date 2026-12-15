import fs from 'node:fs';
import path from 'node:path';

const OUT_PATH = path.resolve('public/data/asteroids.json');
const AU_TO_KM = 149_597_870.7;
const LUNAR_DIST_KM = 384_400;

const MONTH_MAP = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

function formatDateIso(date) {
  return date.toISOString().slice(0, 10);
}

function parseCadDateToIso(cdRaw) {
  const str = String(cdRaw || '').trim();
  const match = /^(\d{4})-([A-Za-z]{3})-(\d{2})/.exec(str);
  if (match) {
    const mm = MONTH_MAP[match[2].toLowerCase()];
    if (mm) return `${match[1]}-${mm}-${match[3]}`;
  }
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(str);
  return isoMatch ? isoMatch[1] : formatDateIso(new Date());
}

function estimateDiameterMeters(diameterKmRaw, sigmaKmRaw, hMagRaw) {
  const diamKm = diameterKmRaw !== null && diameterKmRaw !== undefined
    ? Number(diameterKmRaw)
    : Number.NaN;
  const sigmaKm = sigmaKmRaw !== null && sigmaKmRaw !== undefined
    ? Number(sigmaKmRaw)
    : Number.NaN;

  if (Number.isFinite(diamKm) && diamKm > 0) {
    const centerM = diamKm * 1000;
    const errM = Number.isFinite(sigmaKm) && sigmaKm > 0 ? sigmaKm * 1000 : centerM * 0.1;
    return {
      minM: Math.max(1, Math.round(centerM - errM)),
      maxM: Math.max(1, Math.round(centerM + errM)),
    };
  }

  const hMag = Number(hMagRaw);
  if (Number.isFinite(hMag)) {
    // NASA CNEOS standard albedo bounds (p_v = 0.25 bright silicate to p_v = 0.05 dark carbonaceous)
    const minM = (1329 / Math.sqrt(0.25)) * Math.pow(10, -0.2 * hMag) * 1000;
    const maxM = (1329 / Math.sqrt(0.05)) * Math.pow(10, -0.2 * hMag) * 1000;
    return {
      minM: Math.max(1, Math.round(minM)),
      maxM: Math.max(2, Math.round(maxM)),
    };
  }

  return { minM: 15, maxM: 35 };
}

async function queryCadApi(params) {
  const url = new URL('https://ssd-api.jpl.nasa.gov/cad.api');
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v));
  }
  const res = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`JPL CAD HTTP ${res.status}`);
  }
  return res.json();
}

function mapCadRecords(payload, forceHazardous) {
  const fields = Array.isArray(payload.fields) ? payload.fields : [];
  const rows = Array.isArray(payload.data) ? payload.data : [];
  const idx = Object.fromEntries(fields.map((f, i) => [f, i]));
  const mapped = [];

  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const des = String(row[idx.des] ?? '').trim();
    const cd = String(row[idx.cd] ?? '').trim();
    const distAu = Number(row[idx.dist]);
    const vRelKmS = Number(row[idx.v_rel]);
    const hMag = row[idx.h];
    const diamKm = row[idx.diameter];
    const sigmaKm = row[idx.diameter_sigma];
    const fullname = String(row[idx.fullname] ?? '').trim();

    if (!des || !cd || !Number.isFinite(distAu) || !Number.isFinite(vRelKmS)) {
      continue;
    }

    const missDistanceKm = Math.round(distAu * AU_TO_KM);
    const missDistanceLunar = Math.round((missDistanceKm / LUNAR_DIST_KM) * 100) / 100;
    const velocityKmh = Math.round(vRelKmS * 3600);
    const { minM, maxM } = estimateDiameterMeters(diamKm, sigmaKm, hMag);

    mapped.push({
      id: des.replace(/\s+/g, '-').slice(0, 48),
      name: (fullname || des).replace(/\s+/g, ' ').slice(0, 80),
      closeApproachDate: parseCadDateToIso(cd).slice(0, 24),
      closeApproachFull: cd.slice(0, 40),
      missDistanceKm,
      missDistanceLunar,
      velocityKmh,
      diameterMinM: minM,
      diameterMaxM: maxM,
      hazardous: Boolean(forceHazardous),
      nasaUrl: `https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=${encodeURIComponent(des)}`,
    });
  }

  return mapped;
}

async function fetchFromJplCad() {
  const now = new Date();
  const neoStart = formatDateIso(new Date(now.getTime() - 7 * 86_400_000));
  const neoEnd = formatDateIso(new Date(now.getTime() + 30 * 86_400_000));
  const phaStart = formatDateIso(new Date(now.getTime() - 14 * 86_400_000));
  const phaEnd = formatDateIso(new Date(now.getTime() + 90 * 86_400_000));

  const [neoPayload, phaPayload] = await Promise.all([
    queryCadApi({
      'date-min': neoStart,
      'date-max': neoEnd,
      'dist-max': '0.1',
      sort: 'dist',
      fullname: 'true',
      diameter: 'true',
      limit: 14,
    }),
    queryCadApi({
      pha: 'true',
      'date-min': phaStart,
      'date-max': phaEnd,
      'dist-max': '0.25',
      sort: 'dist',
      fullname: 'true',
      diameter: 'true',
      limit: 8,
    }),
  ]);

  const byId = new Map();
  for (const item of mapCadRecords(neoPayload, false)) {
    byId.set(item.id, item);
  }
  for (const pha of mapCadRecords(phaPayload, true)) {
    const existing = byId.get(pha.id);
    if (existing) {
      existing.hazardous = true;
    } else {
      byId.set(pha.id, pha);
    }
  }

  const items = Array.from(byId.values())
    .sort((a, b) => a.missDistanceKm - b.missDistanceKm)
    .slice(0, 18);

  return {
    source: 'jpl-cad',
    items,
    windowLabel: `${neoStart} a ${neoEnd}`,
  };
}

async function fetchFromNeoWs(apiKey) {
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
    throw new Error(`NASA NeoWs HTTP ${res.status}`);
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
  return {
    source: 'nasa-neows',
    items: items.slice(0, 20),
    windowLabel: `${startDate} a ${endDate}`,
  };
}

async function main() {
  const apiKey = process.env.NASA_API_KEY?.trim();
  let result;

  if (apiKey) {
    try {
      result = await fetchFromNeoWs(apiKey);
    } catch (err) {
      console.warn(`NeoWs falhou (${err.message}); usando NASA/JPL CAD API sem chave...`);
      result = await fetchFromJplCad();
    }
  } else {
    result = await fetchFromJplCad();
  }

  const output = {
    updatedAt: new Date().toISOString(),
    source: result.source,
    count: result.items.length,
    items: result.items,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(
    `Atualizado asteroids.json via ${result.source} com ${result.items.length} asteroides reais (${result.windowLabel}).`,
  );
}

main().catch((err) => {
  console.error('Erro inesperado ao atualizar asteroides:', err.message);
  process.exit(1);
});
