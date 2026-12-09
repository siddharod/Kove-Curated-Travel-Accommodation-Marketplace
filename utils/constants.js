const CATEGORIES = [
  'Beachfront',
  'Mountains',
  'Cabins',
  'Luxury stays',
  'Countryside',
  'Apartments',
  'Trending destinations',
];

const PROPERTY_TYPES = [
  'Entire villa',
  'Private cabin',
  'Boutique apartment',
  'Architectural home',
  'Loft',
  'Chalet',
  'Cottage',
  'Penthouse',
];

const AMENITIES = [
  'Wi-Fi',
  'Kitchen',
  'Pool',
  'Hot tub',
  'Air conditioning',
  'Dedicated workspace',
  'Free parking',
  'Ocean view',
  'Fireplace',
  'Washer',
  'EV charger',
  'Patio or balcony',
  'Gym',
  'Pet friendly',
];

const CATEGORY_META = {
  Beachfront: { icon: 'bi-water', label: 'Beachfront' },
  Mountains: { icon: 'bi-triangle', label: 'Mountains' },
  Cabins: { icon: 'bi-tree', label: 'Cabins' },
  'Luxury stays': { icon: 'bi-gem', label: 'Luxury stays' },
  Countryside: { icon: 'bi-sun', label: 'Countryside' },
  Apartments: { icon: 'bi-building', label: 'Apartments' },
  'Trending destinations': { icon: 'bi-compass', label: 'Trending destinations' },
};

const AMENITY_ICONS = {
  'Wi-Fi': 'bi-wifi',
  Kitchen: 'bi-cup-hot',
  Pool: 'bi-water',
  'Hot tub': 'bi-thermometer-sun',
  'Air conditioning': 'bi-snow',
  'Dedicated workspace': 'bi-laptop',
  'Free parking': 'bi-p-circle',
  'Ocean view': 'bi-binoculars',
  Fireplace: 'bi-fire',
  Washer: 'bi-droplet',
  'EV charger': 'bi-ev-station',
  'Patio or balcony': 'bi-umbrella',
  Gym: 'bi-heart-pulse',
  'Pet friendly': 'bi-hearts',
};

const SERVICE_FEE_RATE = 0.12;

module.exports = {
  CATEGORIES,
  PROPERTY_TYPES,
  AMENITIES,
  CATEGORY_META,
  AMENITY_ICONS,
  SERVICE_FEE_RATE,
};

