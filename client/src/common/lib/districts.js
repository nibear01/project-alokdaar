// ============================================================================
// ALL 64 DISTRICTS
// ============================================================================
/**
 * OWNER: Common (shared by all members)
 * PURPOSE: The 64 districts of Bangladesh with division and Bangla name.
 *          Shared reference data — used by Rafi's district pickers and Naved's
 *          tile map. Names match what the API stores (English, title case).
 */
export const DISTRICTS = [
  // Rangpur division
  { name: 'Panchagarh', bn: 'পঞ্চগড়', division: 'Rangpur' },
  { name: 'Thakurgaon', bn: 'ঠাকুরগাঁও', division: 'Rangpur' },
  { name: 'Nilphamari', bn: 'নীলফামারী', division: 'Rangpur' },
  { name: 'Lalmonirhat', bn: 'লালমনিরহাট', division: 'Rangpur' },
  { name: 'Kurigram', bn: 'কুড়িগ্রাম', division: 'Rangpur' },
  { name: 'Dinajpur', bn: 'দিনাজপুর', division: 'Rangpur' },
  { name: 'Rangpur', bn: 'রংপুর', division: 'Rangpur' },
  { name: 'Gaibandha', bn: 'গাইবান্ধা', division: 'Rangpur' },
  // Rajshahi division
  { name: 'Joypurhat', bn: 'জয়পুরহাট', division: 'Rajshahi' },
  { name: 'Naogaon', bn: 'নওগাঁ', division: 'Rajshahi' },
  { name: 'Bogura', bn: 'বগুড়া', division: 'Rajshahi' },
  { name: 'Chapainawabganj', bn: 'চাঁপাইনবাবগঞ্জ', division: 'Rajshahi' },
  { name: 'Rajshahi', bn: 'রাজশাহী', division: 'Rajshahi' },
  { name: 'Natore', bn: 'নাটোর', division: 'Rajshahi' },
  { name: 'Sirajganj', bn: 'সিরাজগঞ্জ', division: 'Rajshahi' },
  { name: 'Pabna', bn: 'পাবনা', division: 'Rajshahi' },
  // Mymensingh division
  { name: 'Sherpur', bn: 'শেরপুর', division: 'Mymensingh' },
  { name: 'Jamalpur', bn: 'জামালপুর', division: 'Mymensingh' },
  { name: 'Mymensingh', bn: 'ময়মনসিংহ', division: 'Mymensingh' },
  { name: 'Netrokona', bn: 'নেত্রকোণা', division: 'Mymensingh' },
  // Sylhet division
  { name: 'Sunamganj', bn: 'সুনামগঞ্জ', division: 'Sylhet' },
  { name: 'Sylhet', bn: 'সিলেট', division: 'Sylhet' },
  { name: 'Habiganj', bn: 'হবিগঞ্জ', division: 'Sylhet' },
  { name: 'Moulvibazar', bn: 'মৌলভীবাজার', division: 'Sylhet' },
  // Dhaka division
  { name: 'Tangail', bn: 'টাঙ্গাইল', division: 'Dhaka' },
  { name: 'Kishoreganj', bn: 'কিশোরগঞ্জ', division: 'Dhaka' },
  { name: 'Gazipur', bn: 'গাজীপুর', division: 'Dhaka' },
  { name: 'Narsingdi', bn: 'নরসিংদী', division: 'Dhaka' },
  { name: 'Manikganj', bn: 'মানিকগঞ্জ', division: 'Dhaka' },
  { name: 'Dhaka', bn: 'ঢাকা', division: 'Dhaka' },
  { name: 'Narayanganj', bn: 'নারায়ণগঞ্জ', division: 'Dhaka' },
  { name: 'Munshiganj', bn: 'মুন্সীগঞ্জ', division: 'Dhaka' },
  { name: 'Rajbari', bn: 'রাজবাড়ী', division: 'Dhaka' },
  { name: 'Faridpur', bn: 'ফরিদপুর', division: 'Dhaka' },
  { name: 'Madaripur', bn: 'মাদারীপুর', division: 'Dhaka' },
  { name: 'Shariatpur', bn: 'শরীয়তপুর', division: 'Dhaka' },
  { name: 'Gopalganj', bn: 'গোপালগঞ্জ', division: 'Dhaka' },
  // Khulna division
  { name: 'Kushtia', bn: 'কুষ্টিয়া', division: 'Khulna' },
  { name: 'Meherpur', bn: 'মেহেরপুর', division: 'Khulna' },
  { name: 'Chuadanga', bn: 'চুয়াডাঙ্গা', division: 'Khulna' },
  { name: 'Jhenaidah', bn: 'ঝিনাইদহ', division: 'Khulna' },
  { name: 'Magura', bn: 'মাগুরা', division: 'Khulna' },
  { name: 'Narail', bn: 'নড়াইল', division: 'Khulna' },
  { name: 'Jashore', bn: 'যশোর', division: 'Khulna' },
  { name: 'Satkhira', bn: 'সাতক্ষীরা', division: 'Khulna' },
  { name: 'Khulna', bn: 'খুলনা', division: 'Khulna' },
  { name: 'Bagerhat', bn: 'বাগেরহাট', division: 'Khulna' },
  // Barishal division
  { name: 'Pirojpur', bn: 'পিরোজপুর', division: 'Barishal' },
  { name: 'Jhalokathi', bn: 'ঝালকাঠি', division: 'Barishal' },
  { name: 'Barishal', bn: 'বরিশাল', division: 'Barishal' },
  { name: 'Bhola', bn: 'ভোলা', division: 'Barishal' },
  { name: 'Patuakhali', bn: 'পটুয়াখালী', division: 'Barishal' },
  { name: 'Barguna', bn: 'বরগুনা', division: 'Barishal' },
  // Chattogram division
  { name: 'Brahmanbaria', bn: 'ব্রাহ্মণবাড়িয়া', division: 'Chattogram' },
  { name: 'Cumilla', bn: 'কুমিল্লা', division: 'Chattogram' },
  { name: 'Chandpur', bn: 'চাঁদপুর', division: 'Chattogram' },
  { name: 'Lakshmipur', bn: 'লক্ষ্মীপুর', division: 'Chattogram' },
  { name: 'Noakhali', bn: 'নোয়াখালী', division: 'Chattogram' },
  { name: 'Feni', bn: 'ফেনী', division: 'Chattogram' },
  { name: 'Khagrachhari', bn: 'খাগড়াছড়ি', division: 'Chattogram' },
  { name: 'Rangamati', bn: 'রাঙ্গামাটি', division: 'Chattogram' },
  { name: 'Bandarban', bn: 'বান্দরবান', division: 'Chattogram' },
  { name: 'Chattogram', bn: 'চট্টগ্রাম', division: 'Chattogram' },
  { name: "Cox's Bazar", bn: 'কক্সবাজার', division: 'Chattogram' },
];






// ============================================================================
// LISTS MADE FROM IT
// ============================================================================
export const DIVISIONS = [...new Set(DISTRICTS.map((d) => d.division))];



// CODE SEGMENT 175 - a new level: add it here, in server/src/lib/grades.js and in the locale files.
export const EDUCATION_LEVELS = ['ssc', 'hsc', 'diploma', 'undergraduate', 'postgraduate'];






// ============================================================================
// DISTRICT NAME IN THE CHOSEN LANGUAGE
// ============================================================================
/** Localised district name; falls back to the stored English name. */
export function districtLabel(name, lang) {
  if (lang !== 'bn') return name;
  return DISTRICTS.find((d) => d.name.toLowerCase() === String(name).toLowerCase())?.bn || name;
}
