// Curated destination data. Used by /api/destinations, by the Explore pages, and by the
// offline "demo" planner. Coordinates are approximate (good for a map pin, not for navigation).
// Spot tuple: [name, category, lat, lng, minutes, costINR, blurb]
const S = (t) => ({ name: t[0], category: t[1], lat: t[2], lng: t[3], minutes: t[4], cost: t[5], blurb: t[6] });

const raw = [
  {
    slug: 'goa', name: 'Goa', region: 'West Coast', country: 'India', lat: 15.4989, lng: 73.8278, tone: '#2F8F9D',
    tagline: 'Forts, Portuguese lanes and beaches with very different moods.',
    blurb: 'North Goa is loud and sunburnt, South Goa is slow, and the old Latin quarter in Panaji sits between them. Pick a side of the Mandovi and stay on it for a day.',
    bestTime: 'November to February', tags: ['beach', 'heritage', 'food', 'nightlife'],
    budget: { budget: 2500, moderate: 5500, luxury: 14000 },
    tips: ['Rent a scooter for North Goa, but carry a licence.', 'Beach shacks close during the monsoon, June to September.', 'Book Dudhsagar jeeps from Kulem, not from the roadside.'],
    spots: [
      ['Fort Aguada', 'sightseeing', 15.4925, 73.7737, 90, 50, '17th-century Portuguese fort with a lighthouse and wide sea views.'],
      ['Basilica of Bom Jesus', 'culture', 15.5009, 73.9116, 60, 0, 'Baroque church holding the remains of St Francis Xavier.'],
      ['Fontainhas Latin Quarter', 'culture', 15.4969, 73.8312, 120, 0, 'Colour-washed Portuguese-era lanes, small bakeries and chapels.'],
      ['Chapora Fort', 'sightseeing', 15.605, 73.7366, 75, 0, 'Ruined hill fort with the cliff view from the film Dil Chahta Hai.'],
      ['Palolem Beach', 'relaxation', 15.01, 74.0232, 180, 300, 'Crescent bay in the south, calm water and kayaks at dawn.'],
      ['Dudhsagar Falls', 'nature', 15.3144, 74.3143, 240, 800, 'Four-tier waterfall reached by jeep through the Mollem forest.'],
    ],
  },
  {
    slug: 'jaipur', name: 'Jaipur', region: 'Rajasthan', country: 'India', lat: 26.9124, lng: 75.7873, tone: '#C0577A',
    tagline: 'A walled pink city of palaces, bazaars and hill forts.',
    blurb: 'The old city is a tight grid that rewards walking early, before the heat. Forts are on the ridge; markets are at street level; keep the afternoon for chai and shade.',
    bestTime: 'October to March', tags: ['heritage', 'food', 'shopping', 'culture'],
    budget: { budget: 2200, moderate: 5000, luxury: 16000 },
    tips: ['Reach Amber Fort at opening to beat the queues.', 'Bargain in Johari Bazaar; start at half the first price.', 'A composite ticket covers several monuments and saves money.'],
    spots: [
      ['Amber Fort', 'sightseeing', 26.9855, 75.8513, 150, 550, 'Hilltop palace-fort of red sandstone and marble above Maota Lake.'],
      ['City Palace', 'culture', 26.9258, 75.8236, 120, 700, 'Royal residence with courtyards, museums and textile galleries.'],
      ['Hawa Mahal', 'sightseeing', 26.9239, 75.8267, 45, 200, 'The honeycomb facade, best photographed from the cafes opposite.'],
      ['Jantar Mantar', 'culture', 26.9247, 75.8246, 60, 200, '18th-century observatory with giant stone instruments.'],
      ['Nahargarh Fort', 'sightseeing', 26.9373, 75.8155, 90, 200, 'Ridge fort that looks over the city at sunset.'],
      ['Johari Bazaar', 'shopping', 26.92, 75.828, 120, 800, 'Jewellery, block-print textiles and lac bangles in a covered lane.'],
    ],
  },
  {
    slug: 'alleppey', name: 'Alleppey', wikiTitles: ['Alappuzha'], region: 'Kerala', country: 'India', lat: 9.4981, lng: 76.3388, tone: '#4E9A6B',
    tagline: 'Canals, paddy fields and a houseboat at walking pace.',
    blurb: 'The backwaters are a working landscape of villages, ferries and rice fields. A houseboat is the headline, but a canoe through the narrow canals shows far more.',
    bestTime: 'November to February', tags: ['backwaters', 'nature', 'relaxation', 'food'],
    budget: { budget: 2000, moderate: 6000, luxury: 18000 },
    tips: ['Ask for a smaller boat with a canoe tour included.', 'Try karimeen pollichathu at a toddy shop.', 'Avoid peak boat hours around 11 am to 2 pm.'],
    spots: [
      ['Punnamada Lake houseboat cruise', 'relaxation', 9.5148, 76.354, 300, 4500, 'Slow cruise on the lake where the Nehru Trophy boat race is held.'],
      ['Alappuzha Beach and Lighthouse', 'sightseeing', 9.492, 76.318, 90, 30, 'Old pier and a lighthouse you can climb for a coastal view.'],
      ['Marari Beach', 'relaxation', 9.613, 76.3, 150, 0, 'Quiet fishing-village beach, much emptier than Alleppey Beach.'],
      ['Kumarakom Bird Sanctuary', 'nature', 9.618, 76.43, 120, 150, 'Migratory birds on the Vembanad Lake shore, best early.'],
      ['Pathiramanal Island', 'nature', 9.613, 76.398, 120, 400, 'Small island reached by boat, known for birdlife.'],
      ['Ambalappuzha Sri Krishna Temple', 'culture', 9.384, 76.368, 60, 0, 'Temple known for its sweet milk payasam offering.'],
    ],
  },
  {
    slug: 'hampi', name: 'Hampi', region: 'Karnataka', country: 'India', lat: 15.335, lng: 76.46, tone: '#C9893A',
    tagline: 'Boulder hills and the ruins of an empire.',
    blurb: 'Vijayanagara left more than a thousand monuments scattered across rocks and banana fields. Cycle the flat road, climb a hill at sunrise, and cross the river for the quieter side.',
    bestTime: 'October to February', tags: ['heritage', 'adventure', 'culture', 'budget'],
    budget: { budget: 1500, moderate: 3500, luxury: 9000 },
    tips: ['Start at 6 am; the stone is too hot by midday.', 'Rent a bicycle or e-scooter at the bazaar.', 'Coracle rides are weather-dependent; ask locally.'],
    spots: [
      ['Virupaksha Temple', 'culture', 15.335, 76.46, 60, 0, 'Living temple at the head of the bazaar street, active since the 7th century.'],
      ['Hemakuta Hill sunset', 'nature', 15.334, 76.464, 75, 0, 'Pavilions and small temples on a boulder hill facing the sunset.'],
      ['Vittala Temple and Stone Chariot', 'sightseeing', 15.3427, 76.4747, 120, 40, 'The musical pillars and the stone chariot, Hampi\'s best-known image.'],
      ['Lotus Mahal and Elephant Stables', 'culture', 15.3317, 76.4692, 90, 40, 'Royal enclosure with an Indo-Islamic pavilion and domed stables.'],
      ['Matanga Hill sunrise', 'adventure', 15.3371, 76.4673, 90, 0, 'A 30-minute scramble for the widest view of the ruins.'],
      ['Sanapur Lake', 'relaxation', 15.339, 76.392, 150, 100, 'Reservoir across the river with coracle rides and swimming spots.'],
    ],
  },
  {
    slug: 'udaipur', name: 'Udaipur', region: 'Rajasthan', country: 'India', lat: 24.5854, lng: 73.7125, tone: '#5F8FC4',
    tagline: 'White palaces reflected in lake water.',
    blurb: 'Udaipur is compact: palaces, ghats and lakeside cafes in a few kilometres. Evenings belong to the water; mornings to the City Palace complex and the bazaars behind it.',
    bestTime: 'September to March', tags: ['heritage', 'romance', 'food', 'culture'],
    budget: { budget: 2400, moderate: 5500, luxury: 17000 },
    tips: ['Book a lakeview rooftop table by 5 pm for sunset.', 'Monsoon Palace is best an hour before sunset.', 'Boat rides run until the light goes.'],
    spots: [
      ['City Palace', 'culture', 24.5764, 73.6835, 120, 400, 'Sprawling palace museum above Lake Pichola.'],
      ['Lake Pichola boat ride', 'relaxation', 24.5726, 73.6797, 60, 400, 'Short ride past Jag Mandir and the Lake Palace.'],
      ['Jagdish Temple', 'culture', 24.5802, 73.6836, 40, 0, 'Indo-Aryan temple at the top of a steep flight of steps.'],
      ['Saheliyon ki Bari', 'sightseeing', 24.5992, 73.6874, 60, 50, 'Garden of fountains laid out for royal women in the 18th century.'],
      ['Sajjangarh Monsoon Palace', 'sightseeing', 24.5974, 73.635, 90, 300, 'Hilltop palace with a sunset view across the valley.'],
      ['Gangaur Ghat and Bagore ki Haveli', 'culture', 24.579, 73.6808, 90, 100, 'Lakeside ghat and a haveli with an evening dance show.'],
    ],
  },
  {
    slug: 'varanasi', name: 'Varanasi', region: 'Uttar Pradesh', country: 'India', lat: 25.3176, lng: 82.9739, tone: '#B8642E',
    tagline: 'Ghats, lamps and morning boats on the Ganga.',
    blurb: 'One of the oldest inhabited cities in the world is best taken by water at dawn and on foot after that. The lanes behind the ghats are narrow, so travel light.',
    bestTime: 'October to March', tags: ['spiritual', 'culture', 'food', 'heritage'],
    budget: { budget: 1800, moderate: 4200, luxury: 12000 },
    tips: ['Dawn boat ride: agree a price before boarding.', 'Dress modestly near temples and cremation ghats.', 'Photography is not allowed at Manikarnika Ghat.'],
    spots: [
      ['Dashashwamedh Ghat', 'culture', 25.307, 83.0106, 90, 0, 'The main ghat, and the setting of the evening Ganga aarti.'],
      ['Kashi Vishwanath Temple', 'culture', 25.3109, 83.0107, 90, 0, 'One of the twelve jyotirlingas; expect queues and security checks.'],
      ['Assi Ghat sunrise', 'relaxation', 25.2882, 83.0063, 90, 0, 'Quieter southern ghat with yoga and music at dawn.'],
      ['Sarnath', 'sightseeing', 25.3811, 83.0227, 150, 100, 'Where the Buddha gave his first sermon; stupa, museum and park.'],
      ['Ramnagar Fort', 'sightseeing', 25.2693, 83.0309, 90, 100, 'Riverside fort-museum across the Ganga from the old city.'],
      ['Kachori Gali and Vishwanath Gali food walk', 'food', 25.3105, 83.0098, 90, 300, 'Kachori-sabzi, malaiyo and lassi in the lanes by the temple.'],
    ],
  },
  {
    slug: 'manali', name: 'Manali', region: 'Himachal Pradesh', country: 'India', lat: 32.2432, lng: 77.1892, tone: '#6C8FA8',
    tagline: 'Deodar forests, snow passes and cafe-lined Old Manali.',
    blurb: 'A mountain base for treks, rafting and winter snow. Most of the roadside is touristy; the good parts are Old Manali, the Vashisht side and the villages up the valley.',
    bestTime: 'March to June, December to January for snow', tags: ['mountains', 'adventure', 'nature', 'budget'],
    budget: { budget: 2000, moderate: 4800, luxury: 13000 },
    tips: ['Rohtang and Atal Tunnel access needs permits; check ahead.', 'Carry layers even in summer.', 'Book a Volvo from Delhi or Chandigarh in advance.'],
    spots: [
      ['Hadimba Devi Temple', 'culture', 32.248, 77.18, 60, 0, 'Wooden pagoda-style temple in a cedar forest.'],
      ['Old Manali walk and cafes', 'food', 32.259, 77.176, 120, 500, 'Riverside lanes with bakeries, live music and mountain views.'],
      ['Vashisht Hot Springs', 'relaxation', 32.267, 77.189, 75, 0, 'Village with sulphur springs and old stone temples.'],
      ['Jogini Falls hike', 'nature', 32.2849, 77.1862, 150, 0, 'Moderate forest trail to a two-tier waterfall.'],
      ['Solang Valley', 'adventure', 32.316, 77.158, 180, 1500, 'Paragliding, zorbing and snow activities depending on season.'],
      ['Naggar Castle', 'culture', 32.123, 77.174, 90, 100, '15th-century stone and timber castle above the Kullu valley.'],
    ],
  },
  {
    slug: 'leh', name: 'Leh', region: 'Ladakh', country: 'India', lat: 34.1526, lng: 77.5771, tone: '#8A9FB4',
    tagline: 'High desert, monasteries and a very blue lake.',
    blurb: 'At 3,500 metres, the first two days belong to acclimatisation. After that, monasteries, passes and Pangong open up, but distances are long and roads are slow.',
    bestTime: 'May to September', tags: ['mountains', 'adventure', 'culture', 'spiritual'],
    budget: { budget: 2800, moderate: 6500, luxury: 15000 },
    tips: ['Rest the first day; no alcohol and plenty of water.', 'Inner Line Permits are needed for Pangong; arrange them in Leh.', 'Fuel up before leaving town; pumps are scarce outside.'],
    spots: [
      ['Leh Palace and Main Bazaar', 'culture', 34.165, 77.583, 120, 200, 'Nine-storey palace above the old town and a lively market below.'],
      ['Shanti Stupa sunset', 'relaxation', 34.17, 77.569, 75, 0, 'White-domed stupa on a ridge, good for evening light.'],
      ['Thiksey Monastery', 'culture', 34.058, 77.667, 120, 100, 'Hilltop monastery that resembles a small Potala Palace.'],
      ['Hemis Monastery', 'culture', 33.915, 77.701, 120, 100, 'Largest monastery in Ladakh, known for its summer mask festival.'],
      ['Magnetic Hill and Sangam', 'sightseeing', 34.158, 77.388, 120, 0, 'Optical-illusion road and the Indus and Zanskar confluence.'],
      ['Pangong Tso', 'nature', 33.7595, 78.6674, 480, 2500, 'Day-long drive to a lake that shifts from turquoise to deep blue.'],
    ],
  },
  {
    slug: 'gokarna', name: 'Gokarna', region: 'Karnataka', country: 'India', lat: 14.5479, lng: 74.3188, tone: '#D98A4A',
    tagline: 'A temple town with quiet beaches along a cliff-top trail.',
    blurb: 'Fewer crowds than Goa, a pilgrim town in the middle and a coastal trail linking Kudle, Om, Half Moon and Paradise beaches. Easy to reach from Mangaluru by road or train.',
    bestTime: 'October to March', tags: ['beach', 'spiritual', 'budget', 'nature'],
    budget: { budget: 1400, moderate: 3200, luxury: 8500 },
    tips: ['The beach trek is easiest in the morning; carry water.', 'Swim only where locals do; currents are strong.', 'Shacks are simple, so book ahead in December.'],
    spots: [
      ['Mahabaleshwar Temple', 'culture', 14.543, 74.319, 60, 0, 'Ancient Shiva temple on the town beach, with a ritual sea bath tradition.'],
      ['Kudle Beach', 'relaxation', 14.534, 74.32, 150, 100, 'Long crescent with shacks, yoga and an easy sunset.'],
      ['Om Beach', 'relaxation', 14.516, 74.321, 150, 150, 'Beach shaped like the Om symbol, with water sports.'],
      ['Half Moon and Paradise Beach trail', 'adventure', 14.506, 74.317, 180, 0, 'Cliff trail with sea views to two near-empty coves.'],
      ['Mirjan Fort', 'sightseeing', 14.488, 74.423, 75, 0, 'Laterite fort on the Aghanashini river, built in the 16th century.'],
      ['Gokarna main street and seafood', 'food', 14.5445, 74.3185, 90, 400, 'Fresh fish thalis and old wooden houses near the temple.'],
    ],
  },
  {
    slug: 'kyoto', name: 'Kyoto', region: 'Kansai', country: 'Japan', lat: 35.0116, lng: 135.7681, tone: '#B5495B',
    tagline: 'Temples, tea houses and a bamboo grove worth getting up for.',
    blurb: 'Kyoto is a lot of small trips: east for temples and geisha lanes, northwest for Arashiyama, south for the Fushimi gates. Use buses and bicycles, and start before the tour groups.',
    bestTime: 'March to April, November', tags: ['heritage', 'food', 'culture', 'photography'],
    budget: { budget: 7000, moderate: 14000, luxury: 35000 },
    tips: ['Fushimi Inari is open at night and almost empty then.', 'Get an IC card and use the city bus map.', 'Reserve kaiseki dinners well ahead.'],
    spots: [
      ['Fushimi Inari Taisha', 'sightseeing', 34.9671, 135.7727, 150, 0, 'Thousands of vermilion torii gates up a forested mountain.'],
      ['Kinkaku-ji', 'sightseeing', 35.0394, 135.7292, 60, 400, 'The Golden Pavilion, mirrored in its pond.'],
      ['Arashiyama Bamboo Grove', 'nature', 35.017, 135.6713, 90, 0, 'A path through tall bamboo; go before 8 am.'],
      ['Kiyomizu-dera', 'culture', 34.9949, 135.785, 90, 400, 'Wooden temple stage over the hillside, with Higashiyama lanes below.'],
      ['Nishiki Market', 'food', 35.005, 135.765, 90, 1500, 'Five blocks of pickles, tofu, skewers and sweets.'],
      ['Gion evening walk', 'culture', 35.0037, 135.7756, 90, 0, 'Wooden machiya streets where you may glimpse a maiko at dusk.'],
    ],
  },
];

export const destinations = raw.map((d) => ({ ...d, spots: d.spots.map(S) }));
export const bySlug = (slug) => destinations.find((d) => d.slug === String(slug).toLowerCase());
export const findByName = (name) => {
  const n = String(name || '').toLowerCase();
  return destinations.find((d) => n.includes(d.name.toLowerCase()) || n.includes(d.slug));
};
export const CATEGORIES = ['sightseeing', 'food', 'nature', 'culture', 'adventure', 'relaxation', 'shopping', 'transport', 'stay'];
