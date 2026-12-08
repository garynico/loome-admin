// Which Loome branch this copy of the app serves. The Bandung copy only
// needs NEXT_PUBLIC_BRANCH_NAME=Bandung set in its own Vercel project.
export const BRANCH_NAME = process.env.NEXT_PUBLIC_BRANCH_NAME || 'Sampit'
