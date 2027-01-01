/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Real, openly licensed photos of schools and students in Bangladesh
 *          used on the landing page. Every entry keeps its author, licence and
 *          source because the CC licences require visible credit — add those
 *          three whenever you add a photo. Captions live in the locale files
 *          under landing.photos.<id>; keep them to what the source page says.
 */
import classroom from '../../../assets/photos/classroom-alphabet.webp';
import boysClass from '../../../assets/photos/ucep-boys-class.webp';
import workshop from '../../../assets/photos/ucep-workshop.webp';
import teachers from '../../../assets/photos/ucep-teachers.webp';
import shoes from '../../../assets/photos/shoe-circle.webp';
import cycling from '../../../assets/photos/cycling-to-school.webp';
import boishakh from '../../../assets/photos/pohela-boishakh.webp';
import parade from '../../../assets/photos/school-parade.webp';
import rangamati from '../../../assets/photos/rangamati-club.webp';
import swapna from '../../../assets/photos/swapna.webp';
import assembly from '../../../assets/photos/budhrail-assembly.webp';
import slates from '../../../assets/photos/slates.webp';
import benchNotes from '../../../assets/photos/bench-notes.webp';






// ============================================================================
// LICENCES AND PHOTOGRAPHERS
// ============================================================================
const LICENCES = {
  pdm: ['Public domain', 'https://creativecommons.org/publicdomain/mark/1.0/'],
  by2: ['CC BY 2.0', 'https://creativecommons.org/licenses/by/2.0/'],
  by4: ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'],
  bysa2: ['CC BY-SA 2.0', 'https://creativecommons.org/licenses/by-sa/2.0/'],
  bysa4: ['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'],
};




const DFID = 'DFID (UK)';
const AUSAID = 'Conor Ashleigh / AusAID';
const COMMONS = 'https://commons.wikimedia.org/wiki/File:';




// Builds one photo object. Every list below uses it.
const photo = (id, src, w, h, author, licence, source, focus = 'center') => ({
  id, src, w, h, author, licence: LICENCES[licence][0], licenceUrl: LICENCES[licence][1], source, focus,
});






// ============================================================================
// PHOTO LISTS
// CODE SEGMENT 219 - a new photo: import the file above, add one photo(...) line, and add its caption to landing.photos.* in both locale files.
// ============================================================================
/** Hero viewer, first one is shown on load. `focus` = object-position when cropped. */
export const HERO_PHOTOS = [
  photo('classroom', classroom, 1024, 768, 'U.S. Embassy Dhaka', 'pdm', 'https://www.flickr.com/photos/89616529@N03/34049726726', '55% center'),
  photo('boysClass', boysClass, 1280, 960, DFID, 'by2', `${COMMONS}Cool_for_school_(26882547036).jpg`, '60% center'),
  photo('workshop', workshop, 1280, 968, DFID, 'by2', `${COMMONS}Cool_for_school_(26310465194).jpg`, '55% center'),
  photo('teachers', teachers, 1280, 853, DFID, 'by2', `${COMMONS}Cool_for_school_(26915881535).jpg`, '15% center'),
];




export const WALL_PHOTOS = [
  photo('shoes', shoes, 1200, 800, AUSAID, 'by4', `${COMMONS}Each_morning_at_BRAC_schools_throughout_Bangladesh_children_create_a_circle_with_their_shoes_before_entering_the_classroom._(10693841406).jpg`),
  photo('swapna', swapna, 1024, 683, DFID, 'by2', 'https://www.flickr.com/photos/14214150@N02/20574262260'),
  photo('cycling', cycling, 1200, 900, 'Nuhu Abdullah', 'bysa4', `${COMMONS}Two_village_school_girls_are_driving_bicycle.jpg`),
  photo('boishakh', boishakh, 1200, 675, 'Labib Ittihadul', 'by2', `${COMMONS}Bangladeshi_students_celebrating_Pohela_Boishakh_(17152698105).jpg`),
  photo('assembly', assembly, 1200, 675, 'Mdmahbub64', 'bysa4', `${COMMONS}Budhrail_primary_school.jpg`),
  photo('rangamati', rangamati, 1024, 683, DFID, 'bysa2', 'https://www.flickr.com/photos/14214150@N02/8405276063'),
  photo('parade', parade, 1200, 800, 'Sajidhasan2003', 'bysa4', `${COMMONS}Parade_of_school_girls_in_Bangladeah.jpg`),
];




/** Campaign card headers: objects only, so nobody pictured is taken for that campaign's student. */
export const CARD_PHOTOS = [
  photo('slates', slates, 900, 600, AUSAID, 'by4', `${COMMONS}Year_3_students_wait_patiently_in_Dashura_Primary_school_in_Manikgunj,_Bangladesh._AusAID_funds_a_range_of_core_programs_including_its_education_work_primarily_in_formal_education._(10660200216).jpg`),
  photo('benchNotes', benchNotes, 900, 633, 'Nasir Khan Saikat', 'bysa2', 'https://www.flickr.com/photos/48383507@N06/42969719104'),
];

export const ALL_PHOTOS = [...HERO_PHOTOS, ...WALL_PHOTOS, ...CARD_PHOTOS];
