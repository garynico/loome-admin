// Settings that differ per Loome branch. Each branch's copy of the app sets
// these in its own Vercel project; the defaults below are Sampit's.
//   NEXT_PUBLIC_BRANCH_NAME  shown in the header, sidebar, login and tab title
//   NEXT_PUBLIC_MAPS_LINK    Google Maps link sent in WhatsApp messages
export const BRANCH_NAME = process.env.NEXT_PUBLIC_BRANCH_NAME || 'Sampit'

// Sampit's link is only a fallback for Sampit itself: another branch without
// its own link sends no location rather than Sampit's.
const SAMPIT_MAPS_LINK = 'maps.app.goo.gl/ZAgDR6Ewjppjf5JP7?g_st=ic'
export const MAPS_LINK = process.env.NEXT_PUBLIC_MAPS_LINK || (BRANCH_NAME === 'Sampit' ? SAMPIT_MAPS_LINK : '')

// The "Lokasi" lines of a WhatsApp message, ending in a blank line; empty when
// the branch has no maps link yet.
export const LOCATION_LINES = MAPS_LINK ? `Lokasi:\n📍Loome Hair Removal\n${MAPS_LINK}\n\n` : ''
