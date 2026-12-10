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

const CANCELLATION_POLICIES = {
  flexible: {
    key: 'flexible',
    label: 'Flexible',
    summary: 'Full refund up to 24 hours before check-in.',
    details: 'Cancel at least 24 hours before check-in for a 100% refund eligibility. Cancellations within 24 hours are non-refundable.',
  },
  moderate: {
    key: 'moderate',
    label: 'Moderate',
    summary: 'Full refund 5+ days prior; 50% refund 1–5 days prior.',
    details: 'Cancel at least 5 days before check-in for 100% refund eligibility, 24h–5 days before for 50%, or 0% within 24 hours.',
  },
  strict: {
    key: 'strict',
    label: 'Strict',
    summary: 'Full refund 14+ days prior; 50% refund 7–14 days prior.',
    details: 'Cancel at least 14 days before check-in for 100% refund eligibility, 7–14 days before for 50%, or 0% within 7 days.',
  },
};

const CURRENCIES = {
  USD: { code: 'USD', symbol: '$', label: 'US Dollar', decimals: 0 },
  EUR: { code: 'EUR', symbol: '€', label: 'Euro', decimals: 0 },
  GBP: { code: 'GBP', symbol: '£', label: 'British Pound', decimals: 0 },
  JPY: { code: 'JPY', symbol: '¥', label: 'Japanese Yen', decimals: 0 },
  CAD: { code: 'CAD', symbol: 'C$', label: 'Canadian Dollar', decimals: 0 },
  AUD: { code: 'AUD', symbol: 'A$', label: 'Australian Dollar', decimals: 0 },
  INR: { code: 'INR', symbol: '₹', label: 'Indian Rupee', decimals: 0 },
};

const REPORT_REASONS = {
  misleading_info: 'Misleading property information',
  suspicious_listing: 'Suspicious or duplicate listing',
  inappropriate_images: 'Inappropriate or stolen images',
  incorrect_location: 'Incorrect location details',
  potential_scam: 'Potential scam or off-platform payment demand',
  suspicious_activity: 'Suspicious host or account activity',
};

const SUPPORT_CATEGORIES = {
  booking_issue: 'Booking issue',
  payment_issue: 'Payment or pricing issue',
  listing_issue: 'Listing issue',
  account_issue: 'Account or verification issue',
  technical_issue: 'Technical issue',
  other: 'Other inquiry',
};

const SERVICE_FEE_RATE = 0.12;

module.exports = {
  CATEGORIES,
  PROPERTY_TYPES,
  AMENITIES,
  CATEGORY_META,
  AMENITY_ICONS,
  CANCELLATION_POLICIES,
  CURRENCIES,
  REPORT_REASONS,
  SUPPORT_CATEGORIES,
  SERVICE_FEE_RATE,
};
