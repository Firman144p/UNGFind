import { ReportItem } from '../types';

export const HERO_CAMPUS_IMAGE =
  '/src/assets/images/campus_lost_found_visual_1797417719191.jpg';

const BASE_MS = new Date('2026-12-15T10:00:00Z').getTime();

/**
 * Fictional sample records clearly flagged with isDemo: true.
 * Used strictly in an isolated, labeled Demo Preview mode and NEVER mixed into real Supabase database submissions.
 */
export const DEMO_CATALOG_REPORTS: ReportItem[] = [
  {
    id: 'demo-rep-backpack-041',
    caseCode: 'DEMO-041',
    type: 'Found',
    status: 'Active',
    title: 'Navy Canvas Backpack',
    category: 'Bags',
    description:
      'Sample demo record: A navy blue canvas student backpack with a light periwinkle front pocket, found near reading tables. Private verification notes remain hidden from public listings.',
    location: 'Central Library — 2nd Floor',
    campusArea: 'Central Library',
    incidentDate: '2026-12-15',
    incidentTime: '11:15',
    imageUrl: '/src/assets/images/item_backpack_1797417721498.jpg',
    reporterId: 'demo-fictional-user',
    createdAtMs: BASE_MS,
    updatedAtMs: BASE_MS,
    isDemo: true,
  },
  {
    id: 'demo-rep-charger-040',
    caseCode: 'DEMO-040',
    type: 'Lost',
    status: 'Active',
    title: 'USB-C Laptop Charger',
    category: 'Electronics',
    description:
      'Sample demo record: White 65W USB-C power adapter with a braided white charging cable, left near the front lecture bench after afternoon lab.',
    location: 'Faculty of Engineering — Room B204',
    campusArea: 'Faculty of Engineering',
    incidentDate: '2026-12-14',
    incidentTime: '14:30',
    imageUrl: '/src/assets/images/item_charger_1797417721737.jpg',
    reporterId: 'demo-fictional-user',
    createdAtMs: BASE_MS - 86400000,
    updatedAtMs: BASE_MS - 86400000,
    isDemo: true,
  },
  {
    id: 'demo-rep-earbuds-039',
    caseCode: 'DEMO-039',
    type: 'Found',
    status: 'Claim Submitted',
    title: 'Wireless Earbuds Case',
    category: 'Electronics',
    description:
      'Sample demo record: Matte white wireless earbuds charging case discovered on the café seating bench in the Student Center lobby.',
    location: 'Student Center — Ground Lobby',
    campusArea: 'Student Center',
    incidentDate: '2026-12-13',
    incidentTime: '16:20',
    imageUrl: '/src/assets/images/item_earbuds_1797417721812.jpg',
    reporterId: 'demo-fictional-user',
    createdAtMs: BASE_MS - 2 * 86400000,
    updatedAtMs: BASE_MS - 2 * 86400000,
    isDemo: true,
  },
  {
    id: 'demo-rep-tumbler-038',
    caseCode: 'DEMO-038',
    type: 'Found',
    status: 'Resolved',
    title: 'Matte Silver Tumbler',
    category: 'Drinkware',
    description:
      'Sample demo record: Insulated stainless steel 600ml matte silver water bottle left on a shaded stone bench outside the Rectorate building.',
    location: 'Rectorate Plaza — East Bench',
    campusArea: 'Rectorate Plaza',
    incidentDate: '2026-12-11',
    incidentTime: '09:45',
    imageUrl: '/src/assets/images/item_tumbler_1797417720809.jpg',
    handoverDate: '2026-12-11',
    reporterId: 'demo-fictional-user',
    createdAtMs: BASE_MS - 4 * 86400000,
    updatedAtMs: BASE_MS - 4 * 86400000,
    isDemo: true,
  },
];
