// Settings that differ per Loome branch. Each branch's copy of the app sets
// these in its own Vercel project; the defaults below are Sampit's.
//   NEXT_PUBLIC_BRANCH_NAME  shown in the header, sidebar, login and tab title
//   NEXT_PUBLIC_MAPS_LINK    Google Maps link sent in WhatsApp messages
export const BRANCH_NAME = process.env.NEXT_PUBLIC_BRANCH_NAME || 'Sampit'
export const MAPS_LINK = process.env.NEXT_PUBLIC_MAPS_LINK || 'maps.app.goo.gl/ZAgDR6Ewjppjf5JP7?g_st=ic'
