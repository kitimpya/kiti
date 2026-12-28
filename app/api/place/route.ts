import {placeState} from '../../../lib/place.mjs';
export const dynamic='force-dynamic';
/** Tells the admin page if the county finder works. Says nothing about the key or any visitor. */
export async function GET(){return Response.json(placeState(),{headers:{'Cache-Control':'no-store'}})}
