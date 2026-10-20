/**
 * The categories and finding types shushot reports.
 *
 * A category is what people switch on and off in the review panel. A type is one kind of
 * finding inside a category, with the name shown in the list and the short tag drawn by the
 * "Label" cover style.
 */

export const CATEGORIES = [
  { id: 'phone', label: 'Phone numbers', hint: 'Indian and international numbers' },
  { id: 'address', label: 'Postal codes', hint: 'Indian PIN, US ZIP and UK postcodes' },
  { id: 'id', label: 'Indian IDs', hint: 'Aadhaar, PAN, GSTIN, passport, vehicle and voter ID' },
  { id: 'financial', label: 'Financial', hint: 'Cards, IFSC, account numbers and UPI IDs' },
  { id: 'personal', label: 'Contact and identity', hint: 'Emails, dates of birth and your own words' },
  { id: 'secrets', label: 'Developer secrets', hint: 'Keys, tokens, AWS IDs, IP addresses and URLs' },
  { id: 'faces', label: 'Faces', hint: 'Photos and avatars' },
  { id: 'codes', label: 'QR codes and barcodes', hint: 'Payment, login and tracking codes' },
  { id: 'manual', label: 'Added by you', hint: 'Boxes you drew' },
];

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id);

export const TYPES = {
  phone: { category: 'phone', label: 'Phone number', tag: 'PHONE' },
  pin: { category: 'address', label: 'PIN code', tag: 'PIN' },
  zip: { category: 'address', label: 'ZIP code', tag: 'ZIP' },
  postcode: { category: 'address', label: 'UK postcode', tag: 'POSTCODE' },
  aadhaar: { category: 'id', label: 'Aadhaar number', tag: 'AADHAAR' },
  aadhaarVid: { category: 'id', label: 'Aadhaar virtual ID', tag: 'AADHAAR VID' },
  pan: { category: 'id', label: 'PAN', tag: 'PAN' },
  gstin: { category: 'id', label: 'GSTIN', tag: 'GSTIN' },
  passport: { category: 'id', label: 'Passport number', tag: 'PASSPORT' },
  plate: { category: 'id', label: 'Vehicle number', tag: 'PLATE' },
  voterId: { category: 'id', label: 'Voter ID', tag: 'VOTER ID' },
  card: { category: 'financial', label: 'Card number', tag: 'CARD' },
  cvv: { category: 'financial', label: 'Card security code', tag: 'CVV' },
  ifsc: { category: 'financial', label: 'IFSC', tag: 'IFSC' },
  account: { category: 'financial', label: 'Bank account number', tag: 'ACCOUNT' },
  upi: { category: 'financial', label: 'UPI ID', tag: 'UPI' },
  email: { category: 'personal', label: 'Email address', tag: 'EMAIL' },
  dob: { category: 'personal', label: 'Date of birth', tag: 'DOB' },
  word: { category: 'personal', label: 'Your word', tag: 'HIDDEN' },
  awsAccount: { category: 'secrets', label: 'AWS account ID', tag: 'AWS ACCOUNT' },
  arn: { category: 'secrets', label: 'AWS ARN', tag: 'ARN' },
  awsKey: { category: 'secrets', label: 'AWS access key ID', tag: 'AWS KEY' },
  awsSecret: { category: 'secrets', label: 'AWS secret access key', tag: 'AWS SECRET' },
  apiKey: { category: 'secrets', label: 'API key', tag: 'API KEY' },
  jwt: { category: 'secrets', label: 'JSON Web Token', tag: 'JWT' },
  privateKey: { category: 'secrets', label: 'Private key', tag: 'PRIVATE KEY' },
  secret: { category: 'secrets', label: 'Labelled secret', tag: 'SECRET' },
  token: { category: 'secrets', label: 'Random-looking token', tag: 'TOKEN' },
  ipv4: { category: 'secrets', label: 'IPv4 address', tag: 'IP' },
  ipv6: { category: 'secrets', label: 'IPv6 address', tag: 'IP' },
  urlSecret: { category: 'secrets', label: 'Secret in a URL', tag: 'URL SECRET' },
  face: { category: 'faces', label: 'Face', tag: 'FACE' },
  qr: { category: 'codes', label: 'QR code', tag: 'QR' },
  barcode: { category: 'codes', label: 'Barcode', tag: 'BARCODE' },
  manual: { category: 'manual', label: 'Your box', tag: 'HIDDEN' },
};

/**
 * Findings at or above this confidence are covered by default. Lower ones are listed as
 * "possible" and start unticked, so a bare six-digit number with no address nearby does not
 * get covered unless someone asks for it.
 */
export const KEEP_THRESHOLD = 0.5;
