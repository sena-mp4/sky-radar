export type EarthLandmarkCategory =
  | 'capital'
  | 'observatory'
  | 'spaceport'
  | 'natural';

export interface EarthLandmark {
  id: string;
  name: string;
  country: string;
  category: EarthLandmarkCategory;
  lat: number;
  lon: number;
  elevation: number;
  description: string;
  minOrbitDistToShow: number;
}

/**
 * 28 curated global landmarks visible on the 3D Earth globe.
 * Progressive reveal thresholds (`minOrbitDistToShow`):
 * - Tier 1 (major global sites): <= 78
 * - Tier 2 (observatories, spaceports, polar station): <= 42
 * - Tier 3 (regional capitals & centers): <= 26
 */
export const EARTH_LANDMARKS: EarthLandmark[] = [
  // --- Tier 1: Major sites (<= 78) ---
  {
    id: 'teresina',
    name: 'Teresina, PI',
    country: 'Brasil',
    category: 'capital',
    lat: -5.09,
    lon: -42.80,
    elevation: 72,
    description:
      'Localização padrão do Sky Radar no Nordeste brasileiro, próxima ao Equador celeste.',
    minOrbitDistToShow: 78,
  },
  {
    id: 'brasilia',
    name: 'Brasília, DF',
    country: 'Brasil',
    category: 'capital',
    lat: -15.79,
    lon: -47.88,
    elevation: 1172,
    description:
      'Capital federal no Planalto Central, com horizonte amplo e clima seco no inverno.',
    minOrbitDistToShow: 78,
  },
  {
    id: 'new-york',
    name: 'Nova York',
    country: 'EUA',
    category: 'capital',
    lat: 40.71,
    lon: -74.01,
    elevation: 10,
    description:
      'Metrópole costeira do Atlântico Norte e marco icônico nas luzes noturnas da Terra.',
    minOrbitDistToShow: 78,
  },
  {
    id: 'tokyo',
    name: 'Tóquio',
    country: 'Japão',
    category: 'capital',
    lat: 35.68,
    lon: 139.65,
    elevation: 40,
    description:
      'Maior região metropolitana do planeta, ponto de referência no Pacífico Oeste.',
    minOrbitDistToShow: 78,
  },
  {
    id: 'greenwich',
    name: 'Observatório Real de Greenwich',
    country: 'Reino Unido',
    category: 'observatory',
    lat: 51.48,
    lon: 0.00,
    elevation: 46,
    description:
      'Berço do Meridiano Principal (longitude 0°) e referência histórica do tempo GMT.',
    minOrbitDistToShow: 76,
  },
  {
    id: 'south-pole',
    name: 'Polo Sul (Amundsen-Scott)',
    country: 'Antártida',
    category: 'observatory',
    lat: -90.00,
    lon: 0.00,
    elevation: 2835,
    description:
      'Estação polar com seis meses de noite contínua e atmosfera ultrasseca para telescópios de micro-ondas.',
    minOrbitDistToShow: 76,
  },
  {
    id: 'sydney',
    name: 'Sydney',
    country: 'Austrália',
    category: 'capital',
    lat: -33.87,
    lon: 151.21,
    elevation: 58,
    description:
      'Portal do hemisfério sul com acesso privilegiado ao centro da Via Láctea e Nuvens de Magalhães.',
    minOrbitDistToShow: 75,
  },
  {
    id: 'everest',
    name: 'Monte Everest',
    country: 'Nepal / Tibete',
    category: 'natural',
    lat: 27.99,
    lon: 86.93,
    elevation: 8849,
    description:
      'Ponto mais alto da superfície terrestre, acima de quase 70% da pressão atmosférica ao nível do mar.',
    minOrbitDistToShow: 74,
  },
  {
    id: 'cairo-gize',
    name: 'Cairo / Gizé',
    country: 'Egito',
    category: 'natural',
    lat: 29.98,
    lon: 31.13,
    elevation: 60,
    description:
      'Berço histórico da astronomia antiga; as Grandes Pirâmides seguem alinhamento quase exato aos pontos cardeais.',
    minOrbitDistToShow: 72,
  },
  {
    id: 'cape-town',
    name: 'Cidade do Cabo',
    country: 'África do Sul',
    category: 'capital',
    lat: -33.92,
    lon: 18.42,
    elevation: 25,
    description:
      'Encontro dos oceanos Atlântico e Índico, porta de entrada para os observatórios do Karoo.',
    minOrbitDistToShow: 72,
  },

  // --- Tier 2: Observatories, spaceports & high-latitude station (<= 42) ---
  {
    id: 'paranal',
    name: 'Observatório do Paranal (VLT)',
    country: 'Chile',
    category: 'observatory',
    lat: -24.63,
    lon: -70.40,
    elevation: 2635,
    description:
      'Complexo do Very Large Telescope (ESO) no deserto do Atacama, sob um dos céus mais escuros da Terra.',
    minOrbitDistToShow: 42,
  },
  {
    id: 'alma',
    name: 'ALMA Radio Observatory',
    country: 'Chile',
    category: 'observatory',
    lat: -23.02,
    lon: -67.75,
    elevation: 5058,
    description:
      'Rede de 66 radiotelescópios no planalto de Chajnantor capaz de observar berçários estelares frios.',
    minOrbitDistToShow: 42,
  },
  {
    id: 'mauna-kea',
    name: 'Mauna Kea Observatories',
    country: 'Havaí, EUA',
    category: 'observatory',
    lat: 19.82,
    lon: -155.47,
    elevation: 4207,
    description:
      'Cume vulcânico acima das nuvens alísias que abriga telescópios gigantes como Keck, Subaru e Gemini.',
    minOrbitDistToShow: 42,
  },
  {
    id: 'kennedy',
    name: 'Kennedy Space Center',
    country: 'Flórida, EUA',
    category: 'spaceport',
    lat: 28.57,
    lon: -80.65,
    elevation: 3,
    description:
      'Principal espaçoporto orbital dos EUA desde as missões Apollo, Ônibus Espaciais e Artemis.',
    minOrbitDistToShow: 42,
  },
  {
    id: 'alcantara',
    name: 'Centro Espacial de Alcântara',
    country: 'Brasil',
    category: 'spaceport',
    lat: -2.37,
    lon: -44.40,
    elevation: 50,
    description:
      'Base brasileira vizinha a São Luís e Teresina, beneficiada pela velocidade de rotação equatorial.',
    minOrbitDistToShow: 42,
  },
  {
    id: 'kourou',
    name: 'Centro Espacial da Guiana',
    country: 'Guiana Francesa',
    category: 'spaceport',
    lat: 5.24,
    lon: -52.77,
    elevation: 14,
    description:
      'Espaçoporto europeu de onde decolou o Telescópio Espacial James Webb em órbita para L2.',
    minOrbitDistToShow: 42,
  },
  {
    id: 'baikonur',
    name: 'Cosmódromo de Baikonur',
    country: 'Cazaquistão',
    category: 'spaceport',
    lat: 45.96,
    lon: 63.31,
    elevation: 90,
    description:
      'Base de lançamento do Sputnik, de Yuri Gagarin e das missões tripuladas Soyuz à ISS.',
    minOrbitDistToShow: 42,
  },
  {
    id: 'roque-muchachos',
    name: 'Roque de los Muchachos',
    country: 'La Palma, Espanha',
    category: 'observatory',
    lat: 28.76,
    lon: -17.89,
    elevation: 2396,
    description:
      'Observatório atlântico protegido por lei do céu escuro, sede do Gran Telescopio Canarias.',
    minOrbitDistToShow: 42,
  },
  {
    id: 'svalbard',
    name: 'Svalbard',
    country: 'Noruega',
    category: 'natural',
    lat: 78.22,
    lon: 15.63,
    elevation: 28,
    description:
      'Arquipélago ártico estratégico para estações polares de satélites e observação de auroras boreais.',
    minOrbitDistToShow: 40,
  },

  // --- Tier 3: Regional sites (<= 26) ---
  {
    id: 'sao-paulo',
    name: 'São Paulo, SP',
    country: 'Brasil',
    category: 'capital',
    lat: -23.55,
    lon: -46.63,
    elevation: 760,
    description:
      'Maior metrópole da América do Sul e polo científico próximo ao Trópico de Capricórnio.',
    minOrbitDistToShow: 26,
  },
  {
    id: 'rio-de-janeiro',
    name: 'Rio de Janeiro, RJ',
    country: 'Brasil',
    category: 'capital',
    lat: -22.91,
    lon: -43.17,
    elevation: 11,
    description:
      'Sede histórica do Observatório Nacional e do Planetário da Gávea na costa atlântica.',
    minOrbitDistToShow: 26,
  },
  {
    id: 'manaus',
    name: 'Manaus, AM',
    country: 'Brasil',
    category: 'capital',
    lat: -3.12,
    lon: -60.02,
    elevation: 92,
    description:
      'Metrópole amazônica próxima à linha do Equador, com acesso simétrico aos dois hemisférios celestes.',
    minOrbitDistToShow: 26,
  },
  {
    id: 'gsfc',
    name: 'Hubble / GSFC (Washington DC)',
    country: 'EUA',
    category: 'observatory',
    lat: 38.99,
    lon: -76.85,
    elevation: 45,
    description:
      'Centro de controle científico do Telescópio Espacial Hubble no Goddard Space Flight Center.',
    minOrbitDistToShow: 26,
  },
  {
    id: 'houston-jsc',
    name: 'Houston JSC',
    country: 'Texas, EUA',
    category: 'spaceport',
    lat: 29.56,
    lon: -95.09,
    elevation: 13,
    description:
      'Centro Espacial Johnson e Controle de Missão das operações tripuladas da NASA e da ISS.',
    minOrbitDistToShow: 26,
  },
  {
    id: 'paris',
    name: 'Paris',
    country: 'França',
    category: 'capital',
    lat: 48.86,
    lon: 2.35,
    elevation: 35,
    description:
      'Sede do Observatório de Paris (fundado em 1667) e marco histórico da astrometria europeia.',
    minOrbitDistToShow: 26,
  },
  {
    id: 'lisboa',
    name: 'Lisboa',
    country: 'Portugal',
    category: 'capital',
    lat: 38.72,
    lon: -9.14,
    elevation: 2,
    description:
      'Histórico polo da navegação astronômica atlântica e das cartas celestes renascentistas.',
    minOrbitDistToShow: 26,
  },
  {
    id: 'mexico-city',
    name: 'Cidade do México',
    country: 'México',
    category: 'capital',
    lat: 19.43,
    lon: -99.13,
    elevation: 2240,
    description:
      'Altiplano mesoamericano com tradição milenar de calendários solares e observatórios antigos.',
    minOrbitDistToShow: 26,
  },
  {
    id: 'reykjavik',
    name: 'Reykjavík',
    country: 'Islândia',
    category: 'capital',
    lat: 64.15,
    lon: -21.94,
    elevation: 14,
    description:
      'Capital mais setentrional de um Estado soberano, situada sob o cinturão oval de auroras boreais.',
    minOrbitDistToShow: 26,
  },
];

/**
 * Filters Earth landmarks visible from a given orbital camera distance.
 * Higher `minOrbitDistToShow` values represent major global landmarks that
 * appear first when zooming in; ties keep canonical array ordering.
 */
export function filterVisibleEarthLandmarks(
  distance: number,
  maxCount = 28,
): EarthLandmark[] {
  if (!Number.isFinite(distance) || distance < 0) {
    return [];
  }
  const safeMax =
    Number.isFinite(maxCount) && maxCount > 0 ? Math.floor(maxCount) : 0;
  if (safeMax === 0) {
    return [];
  }

  return EARTH_LANDMARKS.filter((lm) => distance <= lm.minOrbitDistToShow)
    .sort((a, b) => b.minOrbitDistToShow - a.minOrbitDistToShow)
    .slice(0, safeMax);
}
